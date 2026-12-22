-- Hadiah check-in harian (widget GIF pojok kanan bawah).
-- Sama dengan php-api/gift_checkin.sql; RPC atomik dipakai Edge Function `gift-checkin`.
CREATE TABLE IF NOT EXISTS public.gift_checkin_receipts (
  user_id       integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  checkin_date  date NOT NULL,
  reward_type   text NOT NULL CHECK (reward_type IN ('zonk', 'balance', 'trial')),
  reward_amount integer NOT NULL DEFAULT 0,
  trial_until   timestamptz NULL,
  converted     boolean NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, checkin_date)
);

CREATE TABLE IF NOT EXISTS public.user_plus_trials (
  user_id    integer PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  started_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.gift_checkin_action(p_token text, p_action text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid         integer;
  v_balance     bigint;
  v_today       date;
  v_next        timestamptz;
  v_existing    public.gift_checkin_receipts%ROWTYPE;
  v_claimed     boolean := false;
  v_already_claimed boolean := false;
  v_first       boolean;
  v_has_plus    boolean := false;
  v_permanent   boolean := false;
  v_type        text;
  v_roll        integer;
  v_amount      integer := 0;
  v_converted   boolean := false;
  v_until       timestamptz;
  v_trial_until timestamptz;
  v_reward      jsonb := NULL;
  v_state       jsonb;
BEGIN
  IF p_token IS NULL OR length(trim(p_token)) = 0 THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Silakan login ulang untuk check-in.');
  END IF;
  IF p_action NOT IN ('get', 'claim') THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Aksi tidak valid.');
  END IF;

  SELECT user_id INTO v_uid FROM public.sessions
   WHERE token = p_token AND expires_at > now()
   ORDER BY id DESC LIMIT 1;
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Silakan login ulang untuk check-in.');
  END IF;

  SELECT balance INTO v_balance FROM public.users WHERE id = v_uid FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Akun tidak ditemukan.');
  END IF;

  SELECT COALESCE((SELECT plus_active = 1 FROM public.users WHERE id = v_uid), false) INTO v_permanent;
  SELECT expires_at INTO v_trial_until FROM public.user_plus_trials
   WHERE user_id = v_uid AND expires_at > now() LIMIT 1;
  v_has_plus := v_permanent OR (v_trial_until IS NOT NULL);

  v_today := (now() AT TIME ZONE 'Asia/Jakarta')::date;
  v_next  := ((v_today + 1)::timestamp AT TIME ZONE 'Asia/Jakarta');

  SELECT * INTO v_existing FROM public.gift_checkin_receipts
   WHERE user_id = v_uid AND checkin_date = v_today FOR UPDATE;
  v_claimed := FOUND;
  v_already_claimed := FOUND;

  IF p_action = 'claim' AND NOT v_claimed THEN
    SELECT NOT EXISTS (SELECT 1 FROM public.gift_checkin_receipts WHERE user_id = v_uid) INTO v_first;

    IF v_first THEN
      -- Check-in pertama untuk semua user → PLUS TRIAL 24 Jam.
      v_type := 'trial';
    ELSE
      -- Setelahnya: 5% Plus Trial, 50% Saldo Rp 5, 45% ZONK.
      v_roll := floor(random() * 100)::integer + 1;
      v_type := CASE WHEN v_roll <= 5 THEN 'trial' WHEN v_roll <= 55 THEN 'balance' ELSE 'zonk' END;
    END IF;

    IF v_type = 'trial' AND v_has_plus THEN
      v_type := 'balance';
      v_converted := true;
    END IF;

    IF v_type = 'balance' THEN
      v_amount := 5;
      UPDATE public.users SET balance = balance + v_amount WHERE id = v_uid RETURNING balance INTO v_balance;
    ELSIF v_type = 'trial' THEN
      v_until := GREATEST(now(), COALESCE(v_trial_until, now())) + interval '24 hours';
      INSERT INTO public.user_plus_trials (user_id, started_at, expires_at)
      VALUES (v_uid, now(), v_until)
      ON CONFLICT (user_id) DO UPDATE
        SET started_at = now(), expires_at = EXCLUDED.expires_at, updated_at = now();
    END IF;

    INSERT INTO public.gift_checkin_receipts (user_id, checkin_date, reward_type, reward_amount, trial_until, converted)
    VALUES (v_uid, v_today, v_type, v_amount, v_until, v_converted)
    RETURNING * INTO v_existing;
    v_claimed := true;
  END IF;

  IF v_claimed THEN
    v_reward := jsonb_build_object(
      'type', v_existing.reward_type,
      'amount', CASE WHEN v_existing.reward_type = 'balance' THEN v_existing.reward_amount ELSE 0 END,
      'trial_until', v_existing.trial_until,
      'converted', v_existing.converted,
      'message', CASE v_existing.reward_type
        WHEN 'trial' THEN 'PLUS TRIAL 24 Jam aktif! Kamu mendapat harga termurah seperti PLUS PERMANENT selama 24 jam.'
        WHEN 'balance' THEN CASE WHEN v_existing.converted
          THEN 'Kamu sudah memiliki PLUS, jadi hadiah trial dikonversi menjadi Saldo Rp 5.'
          ELSE 'Saldo Rp 5 langsung ditambahkan ke akun kamu.' END
        ELSE 'Zonk! Belum beruntung hari ini, coba lagi besok.' END
    );
  END IF;

  IF v_existing.reward_type = 'trial' THEN
    SELECT expires_at INTO v_trial_until FROM public.user_plus_trials
     WHERE user_id = v_uid AND expires_at > now() LIMIT 1;
  END IF;

  v_state := jsonb_build_object(
    'today', v_today,
    'next_day_at', extract(epoch from v_next)::bigint,
    'claimed_today', v_claimed,
    'first_checkin_done', EXISTS (SELECT 1 FROM public.gift_checkin_receipts WHERE user_id = v_uid),
    'reward', v_reward,
    'balance', v_balance::float8,
    'plus_active', v_permanent OR (v_trial_until IS NOT NULL),
    'plus_permanent', v_permanent,
    'plus_trial_active', v_trial_until IS NOT NULL,
    'plus_trial_until', v_trial_until
  );

  RETURN jsonb_build_object('ok', true, 'already_claimed', v_already_claimed, 'reward', v_reward, 'state', v_state);
END;
$$;

REVOKE ALL ON FUNCTION public.gift_checkin_action(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.gift_checkin_action(text, text) TO service_role;
