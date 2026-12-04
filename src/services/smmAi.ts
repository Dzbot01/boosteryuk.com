export type AiMessage = { role: 'user' | 'assistant'; content: string; reasoning_details?: unknown[] };

/** Parser SSE mempertahankan batas event, termasuk UTF-8 dan CRLF yang terbelah. */
export async function streamSmmAi(messages: AiMessage[], catalog: string, onText: (text: string) => void, signal: AbortSignal): Promise<AiMessage> {
  let response: Response;
  try {
    response = await fetch('https://app.boosteryuk.com/api/smm-ai', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: messages.slice(-20), catalog }), signal,
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new Error('Tidak dapat menghubungi Worker AI. Periksa jaringan, domain Worker, dan pengaturan CORS.');
  }
  if (!response.ok) {
    let detail: { message?: unknown; source?: unknown; upstream_status?: unknown; upstream_code?: unknown } | null = null;
    if (response.headers.get('content-type')?.toLowerCase().includes('application/json')) {
      try { detail = await response.json(); } catch { /* gunakan status HTTP */ }
    }
    const source = detail?.source === 'OpenRouter' ? 'OpenRouter' : 'Worker';
    const status = source === 'OpenRouter' && typeof detail?.upstream_status === 'number' ? detail.upstream_status : response.status;
    const message = typeof detail?.message === 'string' && detail.message.trim() ? detail.message.slice(0, 500) : 'Server tidak memberikan pesan error yang dapat dibaca.';
    const code = typeof detail?.upstream_code === 'string' ? `, kode ${detail.upstream_code}` : '';
    throw new Error(`${source} (HTTP ${status}${code}): ${message}`);
  }
  if (!response.body || !response.headers.get('content-type')?.toLowerCase().includes('text/event-stream')) throw new Error(`Worker (HTTP ${response.status}): respons bukan streaming yang valid.`);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '', text = '', finished = false, streamError = '', finishReason = '';
  const reasoning: Record<string, unknown>[] = [];
  const mergeReasoning = (parts: unknown[]) => {
    for (const part of parts) {
      if (!part || typeof part !== 'object' || Array.isArray(part)) throw new Error('Riwayat AI tidak valid');
      const incoming = part as Record<string, unknown>;
      const last = reasoning[reasoning.length - 1];
      const same = last && !last.signature && last.type === incoming.type &&
        ((incoming.index !== undefined && incoming.index === last.index) || (incoming.id !== undefined && incoming.id === last.id));
      if (!same) { reasoning.push({ ...incoming }); continue; }
      for (const [key, value] of Object.entries(incoming)) {
        if (['text', 'summary', 'data'].includes(key) && typeof value === 'string' && typeof last[key] === 'string') last[key] = (last[key] as string) + value;
        else if (value !== null && value !== undefined) last[key] = value;
      }
    }
  };
  const consume = (event: string) => {
    const data = event.split(/\r?\n/).filter((line) => line.startsWith('data:')).map((line) => line.slice(5).trimStart()).join('\n');
    if (!data) return;
    if (data.trim() === '[DONE]') { finished = true; return; }
    const parsed = JSON.parse(data);
    if (parsed.error || parsed.choices?.[0]?.error || parsed.choices?.[0]?.finish_reason === 'error') {
      const error = parsed.error || parsed.choices?.[0]?.error;
      const message = typeof error?.message === 'string' ? error.message.slice(0, 500) : 'Provider tidak memberikan detail error.';
      const code = typeof error?.code === 'number' || typeof error?.code === 'string' ? ` (kode ${error.code})` : '';
      streamError = `OpenRouter${code}: ${message}`; return;
    }
    if (typeof parsed.choices?.[0]?.finish_reason === 'string') finishReason = parsed.choices[0].finish_reason;
    const delta = parsed.choices?.[0]?.delta;
    if (typeof delta?.content === 'string') { text += delta.content; if (text.length > 4000) throw new Error('Jawaban terlalu panjang'); onText(text); }
    if (Array.isArray(delta?.reasoning_details)) mergeReasoning(delta.reasoning_details);
    if (JSON.stringify(reasoning).length > 12000) throw new Error('Riwayat terlalu panjang');
  };
  try {
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      let match: RegExpExecArray | null;
      while ((match = /\r?\n\r?\n/.exec(buffer))) {
        consume(buffer.slice(0, match.index));
        buffer = buffer.slice(match.index + match[0].length);
      }
      if (buffer.length > 65536) throw new Error('Respons terlalu panjang');
      if (done) break;
    }
    if (streamError) throw new Error(streamError);
    if (finishReason === 'length') throw new Error('OpenRouter: respons berhenti karena batas token. Coba kirim pertanyaan yang lebih singkat.');
    if (!finished || !text.trim()) throw new Error('Respons streaming AI tidak lengkap. Coba lagi.');
    return { role: 'assistant', content: text, ...(reasoning.length ? { reasoning_details: reasoning } : {}) };
  } finally { reader.releaseLock(); }
}
