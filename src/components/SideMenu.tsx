import UserAvatar from './UserAvatar';
import AdminDataDot from './AdminDataDot';
import SnowDark from './SnowDark';
import { useAdminNotifications } from '../context/AdminNotificationsContext';
import {
  Award,
  Home,
  Gift,
  History,
  Phone,
  LogOut,
  Settings,
  Sparkles,
  Construction,
  Wallet,
  Receipt,
  ShoppingCart,
  Server,
  CreditCard,
  DollarSign,
  PackageSearch,
  Info,
  FileText,
  ShieldCheck,
  Stamp,
  Megaphone,
  Newspaper,
  Bot,
  LayoutGrid,
  Globe,
  Shield,
  Handshake,
  Smartphone,
  BookOpen,
  ClipboardList,
  Gamepad2,
  Users,
  Crown,
  Star,
  Zap,
  ChevronDown,
  Search,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';

function animateEventText(button: HTMLButtonElement) {
  const label = button.querySelector<HTMLElement>('[data-event-label]');
  if (!label || typeof label.animate !== 'function' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  (label.getAnimations?.() || []).forEach(animation => animation.cancel());
  const colors = ['#00ffff', '#ff33ff', '#a3ff12', '#ffdd00', '#ff4d88', '#6c8cff'];
  const offset = Math.floor(Math.random() * colors.length);
  label.animate([...colors, colors[0]].map((_, index) => {
    const color = colors[(index + offset) % colors.length];
    return { color, textShadow: `0 0 8px ${color}, 0 0 16px ${color}` };
  }), { duration: 1800, easing: 'linear' });
}
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useSiteSettings } from '../context/SiteSettingsContext';
import { usePanelOwner } from '../services/panelApi';
import { IS_CHILD_PANEL } from '../lib/apiBase';

export type PageId =
  | 'event'
  | 'home'
  | 'cek-status'
  | 'riwayat'
  | 'hubungi'
  | 'pengaturan'
  | 'profil'
  | 'payment'
  | 'struk'
  | 'layanan'
  | 'ordervps'
  | 'artikel'
  | 'papan-penilaian'
  | 'about'
  | 'nokos'
  | 'terms'
  | 'manualdepo'
  | 'support'
  | 'privacy'
  | 'riwayat-deposit'
  | 'deposit'
  | 'overview'
  | 'sewa-agen'
  | 'plus'
  | 'topup'
  | 'ppob'
  | 'rekber'
  /** Induk grup yang tidak bernavigasi. */
  | 'buat-pesanan'
  | 'grup-deposit';

export const ROUTE_PATH: Record<PageId, string> = {
  home: '/',
  event: '/event',
  'cek-status': '/cek-status',
  riwayat: '/riwayat-pesanan',
  hubungi: '/hubungi',
  pengaturan: '/',
  profil: '/profil',
  payment: '/payment',
  struk: '/struk',
  layanan: '/layanan',
  rekber: '/jasa-rekber',
  topup: '/topup',
  ppob: '/ppob',
  ordervps: '/nexspace',
  overview: '/overview',
  'sewa-agen': '/sewa-agen-ai',
  deposit: '/deposit',
  'riwayat-deposit': '/riwayat-deposit',
  plus: '/plus',
  about: '/about',
  terms: '/terms',
  privacy: '/privacy',
  support: '/support',
  manualdepo: '/manualdepo',
  nokos: '/otp-service',
  'buat-pesanan': '/layanan',
  'grup-deposit': '/deposit',
  artikel: '/artikel',
  'papan-penilaian': '/papan-penilaian',
};

interface SideMenuProps {
  isOpen: boolean;
  onClose: () => void;
  /** Buka saja (hover rail di desktop). */
  onOpen?: () => void;
}

/** Satu baris menu side panel; `children` dipakai induk grup transaksi. */
export interface SideMenuItem {
  id: PageId;
  icon: typeof Home;
  label: string;
  desc: string;
  badge?: string;
  tag?: string;
  neon?: boolean;
  /** Anak menu yang muncul saat induk diklik. */
  children?: { id: PageId; icon: typeof Home; label: string; desc: string; badge?: string }[];
}

const baseMenu: SideMenuItem[] = [
  { id: 'home', icon: Home, label: 'Dashboard', desc: 'Beranda utama' },
  { id: 'overview', icon: LayoutGrid, label: 'Overview', desc: 'Ringkasan akun & statistik' },
  { id: 'layanan', icon: ShoppingCart, label: 'Buat Pesanan', desc: 'Katalog & order layanan' },
  { id: 'topup', icon: Gamepad2, label: 'Topup Game', desc: 'Top up game & produk digital' },
  { id: 'ppob', icon: Zap, label: 'PPOB', desc: 'Pulsa, paket data, e-money & bayar tagihan' },
  { id: 'ordervps', icon: Server, label: 'NexSpace', desc: 'Server Linux Started & Pro' },
  { id: 'sewa-agen', icon: Bot, label: 'Sewa Agen AI', desc: 'Agen AI WhatsApp, Telegram, dll' },
  { id: 'riwayat', icon: History, label: 'Riwayat Pesanan', desc: 'Tabel riwayat pesanan' },
  { id: 'cek-status', icon: PackageSearch, label: 'Cek Status Pesanan', desc: 'Lacak Status Pesanan' },
  { id: 'event', icon: Gift, label: 'Event', desc: 'Game & event yang berlangsung' },
  { id: 'artikel', icon: BookOpen, label: 'Artikel', desc: 'Panduan & tips' },
  { id: 'papan-penilaian', icon: Star, label: 'Papan Penilaian', desc: 'Bintang & ulasan user' },
  { id: 'about', icon: Info, label: 'Tentang Kami', desc: 'Tentang Kami' },
  { id: 'terms', icon: FileText, label: 'Syarat & Ketentuan', desc: 'Informasi Syarat dan Ketentuan' },
  { id: 'privacy', icon: ShieldCheck, label: 'Privasi dan Keamanan', desc: 'Informasi Keamanan' },
  { id: 'struk', icon: Receipt, label: 'Struk Digital', desc: 'Buat bukti pesanan' },
  { id: 'support', icon: Phone, label: 'Contact Support', desc: 'Bantuan 24 jam' },
  { id: 'plus', icon: Sparkles, label: 'Upgrade', desc: 'Paket Plus & EXTRA', neon: true },
];

/**
 * Grup "Buat Pesanan" — permintaan pemilik: menu Order Nomor, Topup Game, PPOB,
 * dan SMM (layanan) disatukan ke dalam SATU menu induk. Klik induk membuka anak
 * menu di bawahnya: SMM, Nomor/OTP, TopUp Game, PPOB, dan AI Agent.
 * Induk tidak bernavigasi; setiap anak tetap memakai rute lamanya.
 */
export const ORDER_GROUP_CHILDREN: { id: PageId; icon: typeof Home; label: string; desc: string; badge?: string }[] = [
  { id: 'layanan', icon: ShoppingCart, label: 'SMM', desc: 'Katalog & order layanan sosial media' },
  { id: 'nokos', icon: Smartphone, label: 'Nomor/OTP', desc: 'Nomor OTP WhatsApp, Telegram, dll' },
  { id: 'topup', icon: Gamepad2, label: 'TopUp Game', desc: 'Top up game & produk digital' },
  { id: 'ppob', icon: Zap, label: 'PPOB', desc: 'Pulsa, paket data, e-money & bayar tagihan' },
  { id: 'sewa-agen', icon: Bot, label: 'AI Agent', desc: 'Agen AI WhatsApp, Telegram, dll' },
  { id: 'rekber', icon: Handshake, label: 'Jasa Rekber', desc: 'Jasa Rekening Bersama', badge: 'new' },
  { id: 'riwayat', icon: History, label: 'Riwayat Pemesanan', desc: 'Tabel riwayat pesanan' },
  { id: 'cek-status', icon: PackageSearch, label: 'Cek Status Pesanan', desc: 'Lacak Status Pesanan' },
];

export const ORDER_GROUP: SideMenuItem = {
  id: 'buat-pesanan' as PageId,
  icon: ShoppingCart,
  label: 'Pemesanan',
  desc: 'SMM, Nomor/OTP, TopUp Game, PPOB & AI Agent',
  children: ORDER_GROUP_CHILDREN,
};

/** Id menu yang dipindah ke dalam grup Buat Pesanan (tidak lagi tampil di root). */
const ORDER_GROUP_IDS = ORDER_GROUP_CHILDREN.map((item) => item.id);

const authMenu: SideMenuItem[] = [
  { id: 'grup-deposit', icon: CreditCard, label: 'Deposit', desc: 'Isi ulang saldo & riwayat', children: [
    { id: 'deposit', icon: CreditCard, label: 'Deposit Baru', desc: 'Isi ulang saldo' },
    { id: 'riwayat-deposit', icon: History, label: 'Riwayat Deposit', desc: 'Invoice & status pembayaran' },
  ] },
  { id: 'payment', icon: Wallet, label: 'Payment', desc: 'Saldo & transaksi' },
];

// Permintaan pemilik 29 Nov 2026: menu NexSpace disembunyikan dari modal side menu
// (route /nexspace tetap ada untuk tautan langsung).
const HIDDEN_USER_ITEMS = ['payment', 'struk', 'ordervps'];
const HIDDEN_PROFILE_ITEM = 'profil';

export { baseMenu, authMenu };

export const ADMIN_MENU = [
  // Admin juga mendapat dua menu layanan di paling atas, berdampingan seperti di menu user:
  // Order Nomor (OTP) lalu Topup Game.
  { id: 'nokos' as const, icon: Smartphone, label: 'Order Nomor', desc: 'Nomor OTP WhatsApp, Telegram, dll', path: '/otp-service' },
  { id: 'topup' as const, icon: Gamepad2, label: 'Topup Game', desc: 'Top up game & produk digital', path: '/topup' },
  { id: 'cek-status' as const, icon: PackageSearch, label: 'Cek Status Pesanan', desc: 'Lacak Status Pesanan', path: '/cek-status' },
  { id: 'event' as const, icon: Gift, label: 'Event', desc: 'Game & event yang berlangsung', path: '/event' },
  { id: 'ppob' as const, icon: Zap, label: 'PPOB', desc: 'Pulsa, paket data, e-money & bayar tagihan', path: '/ppob' },
  { id: 'events' as const, icon: Gift, label: 'Kelola Event', desc: 'Jadwal & status event', path: '/admin/events' },
  { id: 'orders' as const, icon: ClipboardList, label: 'Data Pesanan', desc: 'Pesanan semua user', path: '/admin/orders' },
  { id: 'squad-verified-ml' as const, icon: ClipboardList, label: 'Squad Verified ML Order', desc: 'Pesanan squad Mobile Legend', path: '/admin/squad-verified-ml' },
  { id: 'reaction-promo-order' as const, icon: ClipboardList, label: 'Reaction Promo Order', desc: 'Pesanan Whatsapp Channel Post Reaction Promo', path: '/admin/reaction-promo-order' },
  { id: 'rekber' as const, icon: Handshake, label: 'Jasa Rekber', desc: 'Room aktif Jasa Rekening Bersama', path: '/admin/rekber', badge: 'new' },
  { id: 'emeterai-test' as const, icon: Stamp, label: 'Test e-Meterai', desc: 'Uji API e-Meterai mode tes', path: '/admin/emeterai-test', badge: 'new' },
  { id: 'users' as const, icon: Users, label: 'Data User', desc: 'Saldo & data user', path: '/admin/users' },
  { id: 'deposits' as const, icon: Wallet, label: 'Data Deposit', desc: 'Deposit terbaru', path: '/admin/deposit' },
  { id: 'childpanel' as const, icon: Globe, label: 'Child Panel', desc: 'Subdomain reseller', path: '/admin/child-panel' },
  { id: 'withdraw' as const, icon: Wallet, label: 'Request Withdraw Child Panel', desc: 'Permintaan pencairan pendapatan', path: '/admin/withdraw' },
  { id: 'brand-ambassador' as const, icon: Award, label: 'Brand Ambassador', desc: 'Data ambassador & request withdraw', path: '/admin/brand-ambassador' },
  { id: 'profit' as const, icon: DollarSign, label: 'My Profit', desc: 'Ringkasan keuangan', path: '/admin/profit' },
  { id: 'website' as const, icon: Settings, label: 'Pengaturan Website', desc: 'Logo, brand & musik', path: '/admin/website' },
  { id: 'ppob-news' as const, icon: Newspaper, label: 'News Update PPOB', desc: 'Berita & kartu promo halaman PPOB', path: '/admin/ppob-news' },
  { id: 'broadcast' as const, icon: Megaphone, label: 'Broadcast', desc: 'Broadcasting', path: '/admin/broadcast' },
  { id: 'nexspace' as const, icon: Server, label: 'NexSpace Pro Request', desc: 'Kirim data login Pro', path: '/admin/nexspace' },
  { id: 'server' as const, icon: Server, label: 'Server Panel', desc: 'Ping provider', path: '/admin/server' },
];

export function getUserMenuItems(
  signedIn: boolean,
  isAdmin: boolean,
  child: boolean,
  hiddenMenuIds: readonly string[] = [],
) {
  const hidden = new Set(hiddenMenuIds);
  const AUTH_REQUIRED = ['event', 'layanan', 'pengaturan', 'riwayat', 'ordervps', 'deposit', 'riwayat-deposit', 'nokos', 'plus', 'sewa-agen', 'overview', 'ppob', 'rekber'];

  // Urutan atas: Dashboard, Overview, lalu SATU menu induk "Buat Pesanan" yang
  // memuat SMM (layanan), Nomor/OTP, TopUp Game, PPOB, dan AI Agent sebagai anak.
  // Menu-menu itu tidak lagi tampil terpisah di root side menu.
  // Anak "Nomor/OTP" (OrderOtpPage) tampil di ROOT DOMAIN maupun child panel —
  // UI halamannya sama; pendapatan OTP root dicatat di My Profit admin.
  const base = [
    baseMenu[0],
    baseMenu[1],
    ORDER_GROUP,
    ...baseMenu.slice(2).filter((item) => !ORDER_GROUP_IDS.includes(item.id)),
  ];
  // base[3] = NexSpace dst; grup deposit disisipkan tepat setelah Buat Pesanan
  // supaya menu transaksi harian tetap di bagian atas side menu.
  const combined = signedIn
   ? [...base.slice(0, 3),...authMenu,...base.slice(3)]
    : base;

  const menuItems = isAdmin
    ? []
    : combined
        .filter(
          (item) =>
            !HIDDEN_USER_ITEMS.includes(item.id) &&
            item.id !== HIDDEN_PROFILE_ITEM &&
            // Induk "Buat Pesanan" tidak dikunci login; ANAK-nya yang disaring di bawah
            // supaya pengunjung tetap melihat TopUp Game seperti sebelum grup dibuat.
            (item.id === 'buat-pesanan' || !AUTH_REQUIRED.includes(item.id) || signedIn) &&
            // Child panel: sembunyikan menu "Upgrade" (upsell tidak relevan di panel kloning).
            !(child && item.id === 'plus'),
        )
        .flatMap((item): SideMenuItem[] => {
          if (hidden.has(`user:${item.id}`)) return [];
          if (!item.children) return [item];
          const children = item.children.filter(
            (kid) =>
              (!AUTH_REQUIRED.includes(kid.id) || signedIn) &&
              !hidden.has(`user:${item.id}:${kid.id}`),
          );
          return children.length ? [{ ...item, children }] : [];
        });

  return menuItems;
}

export type SideMenuSettingCategory = 'Pemesanan' | 'Lainnya';
export interface SideMenuSettingItem {
  id: string;
  label: string;
  description: string;
  category: SideMenuSettingCategory;
}

/** Menu yang dapat diatur dari Pengaturan Website; akses inti Admin Panel Toko dikecualikan. */
export const SIDE_MENU_SETTINGS_ITEMS: SideMenuSettingItem[] = [
  { id: 'user:home', label: 'Dashboard', description: 'Beranda utama', category: 'Lainnya' },
  { id: 'user:overview', label: 'Overview', description: 'Ringkasan akun & statistik', category: 'Lainnya' },
  { id: 'user:buat-pesanan', label: 'Pemesanan', description: 'Grup menu pemesanan', category: 'Pemesanan' },
  { id: 'user:buat-pesanan:layanan', label: 'SMM', description: 'Katalog & order layanan sosial media', category: 'Pemesanan' },
  { id: 'user:buat-pesanan:nokos', label: 'Nomor/OTP', description: 'Nomor OTP WhatsApp, Telegram, dll', category: 'Pemesanan' },
  { id: 'user:buat-pesanan:topup', label: 'TopUp Game', description: 'Top up game & produk digital', category: 'Pemesanan' },
  { id: 'user:buat-pesanan:ppob', label: 'PPOB', description: 'Pulsa, paket data, e-money & bayar tagihan', category: 'Pemesanan' },
  { id: 'user:buat-pesanan:sewa-agen', label: 'AI Agent', description: 'Agen AI WhatsApp, Telegram, dll', category: 'Pemesanan' },
  { id: 'user:buat-pesanan:rekber', label: 'Jasa Rekber', description: 'Jasa Rekening Bersama', category: 'Pemesanan' },
  { id: 'user:buat-pesanan:riwayat', label: 'Riwayat Pemesanan', description: 'Tabel riwayat pesanan', category: 'Pemesanan' },
  { id: 'user:buat-pesanan:cek-status', label: 'Cek Status Pesanan', description: 'Lacak status pesanan', category: 'Pemesanan' },
  { id: 'user:grup-deposit', label: 'Deposit', description: 'Isi ulang saldo & riwayat', category: 'Lainnya' },
  { id: 'user:grup-deposit:deposit', label: 'Deposit Baru', description: 'Isi ulang saldo', category: 'Lainnya' },
  { id: 'user:grup-deposit:riwayat-deposit', label: 'Riwayat Deposit', description: 'Invoice & status pembayaran', category: 'Lainnya' },
  { id: 'user:event', label: 'Event', description: 'Game & event yang berlangsung', category: 'Lainnya' },
  { id: 'user:artikel', label: 'Artikel', description: 'Panduan & tips', category: 'Lainnya' },
  { id: 'user:papan-penilaian', label: 'Papan Penilaian', description: 'Bintang & ulasan user', category: 'Lainnya' },
  { id: 'user:about', label: 'Tentang Kami', description: 'Informasi tentang Boosteryuk', category: 'Lainnya' },
  { id: 'user:terms', label: 'Syarat & Ketentuan', description: 'Informasi syarat dan ketentuan', category: 'Lainnya' },
  { id: 'user:privacy', label: 'Privasi dan Keamanan', description: 'Informasi keamanan', category: 'Lainnya' },
  { id: 'user:support', label: 'Contact Support', description: 'Bantuan 24 jam', category: 'Lainnya' },
  { id: 'user:plus', label: 'Upgrade', description: 'Paket Plus & EXTRA', category: 'Lainnya' },
  { id: 'user:brand-ambassador', label: 'Brand Ambassador', description: 'Menu khusus user Brand Ambassador', category: 'Lainnya' },
  { id: 'user:profil', label: 'Profil & Pengaturan', description: 'Halaman profil akun', category: 'Lainnya' },
  { id: 'admin:nokos', label: 'Order Nomor', description: 'Nomor OTP WhatsApp, Telegram, dll', category: 'Pemesanan' },
  { id: 'admin:topup', label: 'Topup Game (Admin)', description: 'Top up game & produk digital', category: 'Pemesanan' },
  { id: 'admin:cek-status', label: 'Cek Status Pesanan (Admin)', description: 'Lacak status pesanan', category: 'Pemesanan' },
  { id: 'admin:event', label: 'Event (Admin)', description: 'Game & event yang berlangsung', category: 'Lainnya' },
  { id: 'admin:ppob', label: 'PPOB (Admin)', description: 'Pulsa, paket data, e-money & bayar tagihan', category: 'Pemesanan' },
  { id: 'admin:orders', label: 'Data Pesanan', description: 'Pesanan semua user', category: 'Pemesanan' },
  { id: 'admin:events', label: 'Kelola Event', description: 'Jadwal & status event', category: 'Lainnya' },
  { id: 'admin:squad-verified-ml', label: 'Squad Verified ML Order', description: 'Pesanan squad Mobile Legend', category: 'Pemesanan' },
  { id: 'admin:reaction-promo-order', label: 'Reaction Promo Order', description: 'Pesanan Whatsapp Channel Post Reaction Promo', category: 'Pemesanan' },
  { id: 'admin:rekber', label: 'Jasa Rekber (Admin)', description: 'Room aktif Jasa Rekening Bersama', category: 'Pemesanan' },
  { id: 'admin:emeterai-test', label: 'Test e-Meterai', description: 'Uji API e-Meterai mode tes (admin)', category: 'Lainnya' },
  { id: 'admin:users', label: 'Data User', description: 'Saldo & data user', category: 'Lainnya' },
  { id: 'admin:deposits', label: 'Data Deposit', description: 'Deposit terbaru', category: 'Lainnya' },
  { id: 'admin:childpanel', label: 'Child Panel', description: 'Subdomain reseller', category: 'Lainnya' },
  { id: 'admin:withdraw', label: 'Request Withdraw Child Panel', description: 'Permintaan pencairan pendapatan', category: 'Lainnya' },
  { id: 'admin:brand-ambassador', label: 'Brand Ambassador (Admin)', description: 'Data ambassador & request withdraw', category: 'Lainnya' },
  { id: 'admin:profit', label: 'My Profit', description: 'Ringkasan keuangan', category: 'Lainnya' },
  { id: 'admin:website', label: 'Pengaturan Website', description: 'Logo, brand & musik', category: 'Lainnya' },
  { id: 'admin:ppob-news', label: 'News Update PPOB', description: 'Berita & kartu promo halaman PPOB', category: 'Lainnya' },
  { id: 'admin:broadcast', label: 'Broadcast', description: 'Broadcasting', category: 'Lainnya' },
  { id: 'admin:nexspace', label: 'NexSpace Pro Request', description: 'Kirim data login Pro', category: 'Lainnya' },
  { id: 'admin:server', label: 'Server Panel', description: 'Ping provider', category: 'Lainnya' },
];

export function getAdminMenuItems(child: boolean, hiddenMenuIds: readonly string[] = []) {
  const hidden = new Set(hiddenMenuIds);
  return ADMIN_MENU.filter(
    (item) => (!['withdraw', 'events', 'squad-verified-ml', 'reaction-promo-order', 'brand-ambassador'].includes(item.id) || !child)
      && !hidden.has(`admin:${item.id}`),
  );
}

const rupiah = (n?: number | null) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(n) || 0);

/**
 * Side menu unified — SATU komponen satu UI dengan dua mode tampilan:
 *  - Mode OFF (desktop, ≥lg): rail ikon di tepi kiri (64px), termasuk dashboard sebelum login.
 *  - Mode ON: panel penuh (272px) yang "keluar" dari rail (width melebar) — bukan layer terpisah.
 *  - Mobile (<lg): overlay penuh dari kiri (translate-x), seperti biasa.
 *  - DESKTOP: tidak ada tombol toggle terpisah — kursor diarahkan ke ikon-ikon menu (mode off) → panel otomatis terbuka (hover); klik di LUAR panel / Esc menutup (klik di dalam panel berfungsi normal).
 *  Catatan: header tampil di semua ukuran; di MOBILE header memuat logo + judul brand, di DESKTOP header tanpa logo/judul (hanya Playground).
 *           Ikon profil, saldo, Profil & Pengaturan & Keluar berada di footer side menu ini. Playground tetap di header.
 */
export default function SideMenu({ isOpen, onClose, onOpen }: SideMenuProps) {
  const { user, isAdmin, isBrandAmbassador, logout } = useAuth();
  const { markRead } = useAdminNotifications();
  const { settings } = useSiteSettings();
  // Child panel: pemilik panel (admin ke-2) mendapat menu Admin Panel Toko.
  const isPanelOwner = usePanelOwner(user?.token) === true && IS_CHILD_PANEL;
  const navigate = useNavigate();
  const location = useLocation();
  const pathname = location?.pathname || '/';

  // Esc menutup menu + klik di LUAR panel menutup menu (desktop) + kunci scroll body selama terbuka (mobile saja).
  useEffect(() => {
    if (!isOpen) return;
    const lockScroll = window.matchMedia('(max-width: 1023px)').matches;
    const original = document.body.style.overflow;
    if (lockScroll) document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    // Klik DI LUAR panel → otomatis tutup. Klik DI DALAM panel dibiarkan berjalan normal
    // (menu/aksi di dalam panel bekerja & biasanya menutup panel sendiri setelah navigasi),
    // sehingga klik pada item menu tidak "tertelan" oleh fungsi tutup. Desktop saja —
    // di mobile penutupan lewat scrim (panel overlay penuh).
    const onMouseDown = (e: MouseEvent) => {
      if (!window.matchMedia('(min-width: 1024px)').matches) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest('[data-by-menu-toggle]')) return;
      if (t?.closest('[data-by-side-panel]')) return;
      onClose();
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onMouseDown);
    return () => {
      if (lockScroll) document.body.style.overflow = original;
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onMouseDown);
    };
  }, [isOpen, onClose]);

  // Khusus DESKTOP: kursor diarahkan ke ikon-ikon menu (mode OFF / rail) → panel otomatis terbuka,
  // perilakunya sama seperti saat membuka lewat tombol — tetapi cukup dengan mengarahkan kursor.
  // (menutup: klik di luar panel / Esc)
  const openOnHover = () => {
    if (isOpen) return;
    if (typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px) and (hover: hover)').matches) {
      onOpen?.();
    }
  };

  const hiddenMenuIds = Array.isArray(settings.hiddenSideMenuIds) ? settings.hiddenSideMenuIds : [];
  const hiddenMenuIdSet = new Set(hiddenMenuIds);
  const menuItems = getUserMenuItems(user !== null, isAdmin, IS_CHILD_PANEL, hiddenMenuIds);
  // Kata kunci dibersihkan saat panel ditutup atau pindah halaman.
  useEffect(() => { if (!isOpen) setCariMenu(''); }, [isOpen]);
  useEffect(() => { setCariMenu(''); }, [pathname]);
  /** Grup "Buat Pesanan" terbuka/tertutup (klik induk = tampil anak menu). */
  const [orderOpen, setOrderOpen] = useState<boolean | null>(null);
  const [depositOpen, setDepositOpen] = useState<boolean | null>(null);
  useEffect(() => { setOrderOpen(null); setDepositOpen(null); }, [pathname]);
  /**
   * Kolom pencarian di panel/modal side menu: menyaring menu (root maupun anak
   * grup "Buat Pesanan") berdasarkan nama dan keterangannya.
   */
  const [cariMenu, setCariMenu] = useState('');
  const qMenu = cariMenu.trim().toLowerCase();
  /** Cocok bila kata kunci ada di salah satu teks (label/keterangan/tag menu). */
  const kenaCari = (...teks: (string | undefined)[]) =>
    !qMenu || teks.some((t) => (t ?? '').toLowerCase().includes(qMenu));
  /** Rute cocok bila persis sama ATAU sub-rute (mis. /ppob/pulsa-reguler, /topup/free-fire). */
  const ruteCocok = (rute: string) => pathname === rute || pathname.startsWith(`${rute}/`);

  const adminItems = getAdminMenuItems(IS_CHILD_PANEL, hiddenMenuIds);
  /* Induk "Buat Pesanan" tetap tampil bila ada anaknya yang cocok; anak yang
     tidak cocok disembunyikan supaya hasil pencarian langsung terlihat. */
  const menuTampil = qMenu
    ? menuItems
       .map((item) => item.children && !kenaCari(item.label)
        ? { ...item, children: item.children.filter((kid) => kenaCari(kid.label, kid.desc)) }
        : item)
       .filter((item) => item.children ? item.children.length > 0 : kenaCari(item.label, item.desc, item.tag))
    : menuItems;
  const adminTampil = qMenu ? adminItems.filter((item) => kenaCari(item.label, item.desc)) : adminItems;
  const panelOwnerCocok = kenaCari('Admin Panel Toko', 'Pendapatan, pesanan & user panel');
  // Akses inti owner tidak ikut hiddenSideMenuIds dan tetap tampil bila akun owner ber-role admin.
  // Server tetap memverifikasi kepemilikan/admin sebelum mengizinkan data atau pengaturan panel.
  const showPanelOwnerMenu = isPanelOwner;
  const showBrandAmbassadorMenu =
    !isAdmin &&
    (Boolean(isBrandAmbassador) ||
      Boolean(user?.is_brand_ambassador) ||
      String(user?.role || '').toLowerCase() === 'brand_ambassador') &&
    !IS_CHILD_PANEL &&
    !hiddenMenuIdSet.has('user:brand-ambassador');
  const baCocok = kenaCari('Brand Ambassador', 'Komisi & request withdraw');
  const hasilCari = (isAdmin ? adminTampil.length : menuTampil.length)
    + (showPanelOwnerMenu && panelOwnerCocok ? 1 : 0)
    + (showBrandAmbassadorMenu && baCocok ? 1 : 0);
  const cariKosong = !!qMenu && hasilCari === 0;

  const handleNav = (id: PageId) => {
    if (id === 'pengaturan') {
      onClose();
      return;
    }
    navigate(ROUTE_PATH[id]);
    onClose();
  };
  const logoutAndHome = () => {
    logout();
    onClose();
    navigate('/');
  };

  /* ===== kelas baris menu (expanded = panel | collapsed = rail ikon) ===== */
  const expandedRow = (active: boolean, extra = '') =>
    `flex w-full shrink-0 items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors duration-200 ${
      active
        ? 'by-menu-text'
        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
    } ${extra}`;
  const railRow = (active: boolean) =>
    `flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-colors duration-200 ${
      active
        ? 'by-menu-text'
        : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-slate-200'
    }`;

  const initials = user?.initials ?? 'U';
  const avatarGrad = user?.plusActive
    ? 'bg-gradient-to-br from-amber-400 via-amber-500 to-amber-600 ring-2 ring-amber-300 dark:ring-amber-400'
    : 'bg-gradient-to-br from-cyan-500 to-cyan-700';

  /* ===== konten panel — expanded (panel/mobile) atau collapsed (rail desktop) ===== */
  const renderPanel = (expanded: boolean, panelId: string) => (
    <>
      {/* Logo / brand */}
      <div className={`flex shrink-0 items-center gap-2.5 px-3 pt-3 ${expanded ? '' : 'justify-center px-0'}`}>
        <button
          onClick={() => { navigate(isAdmin ? '/admin' : '/'); onClose(); }}
          aria-label="Beranda"
          title="Beranda"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-colors hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <img src={settings.logoUrl} alt={settings.brandName + settings.brandSuffix} className="h-8 w-8 object-contain" />
        </button>
        {expanded && (
          <div className="min-w-0">
            <p className="font-display text-[16px] font-extrabold leading-none tracking-tight">
              <span className="text-sky-400">{settings.brandName}</span>
              <span className="text-black dark:text-white">{settings.brandSuffix}</span>
            </p>
            {isAdmin && <p className="mt-1 text-[9px] font-bold uppercase tracking-[0.18em] text-slate-400 dark:text-slate-500">Admin Panel</p>}
          </div>
        )}
      </div>

      {/* Kolom pencarian menu — tampil di panel penuh (modal mobile & desktop melebar),
          tidak di rail ikon supaya tidak memakan tempat. */}
      {expanded && (
        <div className="shrink-0 px-3 pt-2" data-cari-menu="true">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" strokeWidth={2.2} />
            <input
              type="search"
              value={cariMenu}
              onChange={(event) => setCariMenu(event.target.value)}
              placeholder="Cari menu…"
              aria-label="Cari menu"
              data-input-cari-menu="true"
              className="w-full rounded-xl border border-slate-200 bg-slate-50/80 py-2 pl-9 pr-8 text-[12.5px] font-semibold text-slate-700 outline-none transition-colors placeholder:font-medium placeholder:text-slate-400 focus:border-cyan-300 focus:bg-white dark:border-slate-700/60 dark:bg-slate-800/60 dark:text-slate-200 dark:placeholder:text-slate-500 dark:focus:border-cyan-600/60"
            />
            {cariMenu && (
              <button
                type="button"
                onClick={() => setCariMenu('')}
                aria-label="Hapus pencarian menu"
                data-hapus-cari-menu="true"
                className="absolute right-1.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-200 hover:text-slate-600 dark:hover:bg-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" strokeWidth={2.6} />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Nav */}
      <nav className={`min-h-0 flex-1 overflow-y-auto px-3 py-2 ${expanded ? '' : 'px-0'}`} aria-label="Navigasi">
        {expanded && (
          <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400 dark:text-slate-500">
            {isAdmin? 'Admin Menu' : 'Navigasi'}
          </p>
        )}

        {/* Admin menus */}
        {isAdmin && (
          <ul className={`space-y-1 ${expanded ? '' : 'flex flex-col items-center'}`}>
            {adminTampil.map((item) => {
              const Icon = item.icon;
              const isActive = pathname === item.path || pathname.startsWith(item.path);
              return (
                <li key={item.id}>
                  <button
                    onClick={(event) => { markRead(item.path);if (item.id === 'event') { animateEventText(event.currentTarget); window.setTimeout(() => { navigate(item.path); onClose(); }, 480); return; } navigate(item.path); onClose(); }}
                    title={item.label}
                    aria-label={item.label}
                    aria-current={isActive ? 'page' : undefined}
                    className={`relative ${expanded ? expandedRow(isActive) : railRow(isActive)}`}
                  >
                    <AdminDataDot path={item.path} />
                    <Icon className="h-[17px] w-[17px] shrink-0" strokeWidth={2} />
                    {expanded && (
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                          <span data-event-label={item.id === 'event' ? 'true' : undefined} className="block text-[13px] font-semibold leading-tight">{item.label}</span>
                          {'badge' in item && item.badge && (
                            <span data-menu-badge={item.id}
                              className="rounded-md bg-cyan-50 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wide text-cyan-600 dark:bg-cyan-900/30 dark:text-cyan-400">
                              {item.badge}
                            </span>
                          )}
                        </span>
                        <span className={`block truncate text-[11px] ${isActive? 'opacity-70' : 'text-slate-400 dark:text-slate-500'}`}>
                          {item.desc}
                        </span>
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {/* Admin ke-2 (pemilik child panel) */}
        {showPanelOwnerMenu && panelOwnerCocok && (
          <button
            onClick={() => { navigate('/panel-admin'); onClose(); }}
            title="Admin Panel Toko"
            aria-label="Admin Panel Toko"
            className={expanded
              ? `${expandedRow(pathname.startsWith('/panel-admin'))} mb-1`
              : `${railRow(pathname.startsWith('/panel-admin'))} mb-1`}
          >
            <Shield className="h-[17px] w-[17px] shrink-0" strokeWidth={2} />
            {expanded && (
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-semibold leading-tight">Admin Panel Toko</span>
                <span className="block truncate text-[11px] opacity-70">Pendapatan, pesanan & user panel</span>
              </span>
            )}
          </button>
        )}

        {/* User menus */}
        {!isAdmin && (
          <>
            <ul className={`space-y-1 ${expanded ? '' : 'flex flex-col items-center'}`}>
              {menuTampil.map((item) => {
                const Icon = item.icon;
                const isActive = item.id!== 'pengaturan' && pathname === ROUTE_PATH[item.id];

                /* ===== Induk grup "Buat Pesanan": klik = buka/tutup anak menu ===== */
                if (item.children) {
                  const children = item.children;
                  const groupOpen = item.id === 'buat-pesanan' ? orderOpen : depositOpen;
                  const setGroupOpen = item.id === 'buat-pesanan' ? setOrderOpen : setDepositOpen;
                  const childActive = children.some((child) => ruteCocok(ROUTE_PATH[child.id]));
                  const open = expanded ? !!qMenu || (groupOpen ?? childActive) : false;
                  return (
                    <li key={item.id} data-menu-grup={item.id} className={expanded ? '' : 'flex justify-center'}>
                      <button
                        onClick={() => {
                          // Rail desktop (ikon saja): buka panel penuh + tampilkan anak menu.
                          if (!expanded) { onOpen?.(); setGroupOpen(true); return; }
                          setGroupOpen(!open);
                        }}
                        title={item.label}
                        aria-label={item.label}
                        aria-expanded={open}
                        aria-controls={`menu-anak-${item.id}-${panelId}`}
                        data-menu-induk={item.id}
                        className={`${expanded ? expandedRow(childActive) : railRow(childActive)}`}
                      >
                        <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={2} />
                        {expanded && (
                          <span className="min-w-0 flex-1">
                            <span className="block text-[13px] font-semibold leading-tight">{item.label}</span>
                            <span className={`block truncate text-[11px] ${childActive ? 'opacity-70' : 'text-slate-400 dark:text-slate-500'}`}>
                              {item.desc}
                            </span>
                          </span>
                        )}
                        {expanded && (
                          <ChevronDown
                            className={`h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200 dark:text-slate-500 ${open ? 'rotate-180' : ''}`}
                            strokeWidth={2.4}
                          />
                        )}
                      </button>

                      {/* Anak menu muncul DI BAWAH induk saat induk diklik. */}
                      {expanded && open && (
                        <ul
                          id={`menu-anak-${item.id}-${panelId}`}
                          data-anak-buat-pesanan={item.id === 'buat-pesanan' ? "true" : undefined}
                          data-anak-deposit={item.id === 'grup-deposit' ? "true" : undefined}
                          className="ml-4 mt-1 space-y-0.5 border-l border-slate-200 pl-2.5 dark:border-slate-700/60"
                        >
                          {children.map((child) => {
                            const ChildIcon = child.icon;
                            const active = ruteCocok(ROUTE_PATH[child.id]);
                            return (
                              <li key={child.id}>
                                <button
                                  onClick={() => handleNav(child.id)}
                                  title={child.label}
                                  aria-label={child.label}
                                  aria-current={active ? 'page' : undefined}
                                  data-anak-menu={child.id}
                                  className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left transition-colors duration-200 ${
                                    active
                                      ? 'by-menu-text'
                                      : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white'
                                  }`}
                                >
                                  <ChildIcon className="h-4 w-4 shrink-0" strokeWidth={2} />
                                  <span className="min-w-0 flex-1">
                                    <span className="flex items-center gap-1.5">
                                      <span className="block text-[12.5px] font-semibold leading-tight">{child.label}</span>
                                      {child.badge && (
                                        <span data-menu-badge={child.id}
                                          className="rounded-md bg-cyan-50 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wide text-cyan-600 dark:bg-cyan-900/30 dark:text-cyan-400">
                                          {child.badge}
                                        </span>
                                      )}
                                    </span>
                                    <span className="block truncate text-[10.5px] text-slate-400 dark:text-slate-500">{child.desc}</span>
                                  </span>
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </li>
                  );
                }

                return (
                  <li key={item.id} className={expanded ? '' : 'flex justify-center'}>
                    <button
                      onClick={(event) => { if (item.id === 'event') { animateEventText(event.currentTarget); window.setTimeout(() => handleNav(item.id), 480); return; } handleNav(item.id); }}
                      title={item.label}
                      aria-label={item.label}
                      aria-current={isActive ? 'page' : undefined}
                      className={`${expanded ? expandedRow(isActive) : railRow(isActive)} ${item.neon&& expanded? 'neon-menu-item active' : ''}`}
                    >
                      <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={2} />
                      {expanded && (
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-2">
                            <span data-event-label={item.id === 'event' ? 'true' : undefined} className="block text-[13px] font-semibold leading-tight">{item.label}</span>
                            {item.tag && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-amber-700 dark:bg-amber-900/30 dark:text-amber-400">
                                <Construction className="h-2.5 w-2.5" />
                                {item.tag}
                              </span>
                            )}
                          </span>
                          <span className={`block truncate text-[11px] ${isActive? 'opacity-70' : 'text-slate-400 dark:text-slate-500'}`}>
                            {item.desc}
                          </span>
                        </span>
                      )}
                      {expanded && item.badge && (
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${isActive ? 'bg-cyan-600 text-white' : 'bg-cyan-50 text-cyan-600 ring-1 ring-cyan-100 dark:bg-cyan-900/30 dark:text-cyan-400 dark:ring-cyan-700/40'}`}>
                          {item.badge}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>

            {expanded && !qMenu && (
              <div className="mt-4 rounded-2xl border border-cyan-100 bg-gradient-to-br from-cyan-50 to-white p-3.5 dark:border-cyan-800/30 dark:from-cyan-900/20 dark:to-slate-900">
                <div className="flex items-center gap-2 text-cyan-700 dark:text-cyan-400">
                  <Sparkles className="h-4 w-4" strokeWidth={2.3} />
                  <p className="text-[12px] font-bold">Tips booster</p>
                </div>
                <p className="mt-1.5 text-[11.5px] leading-relaxed text-slate-500 dark:text-slate-400">
                  Simpan ID pesanan setelah checkout agar mudah dilacak kapan saja.
                </p>
              </div>
            )}
          </>
        )}

        {/* Tidak ada menu yang cocok dengan kata kunci. */}
        {expanded && cariKosong && (
          <div
            data-cari-menu-kosong="true"
            className="rounded-xl border border-dashed border-slate-200 px-3 py-4 text-center dark:border-slate-700/60"
          >
            <p className="text-[12px] font-semibold text-slate-500 dark:text-slate-400">
              Tidak ada menu untuk “{cariMenu.trim()}”
            </p>
            <button
              type="button"
              onClick={() => setCariMenu('')}
              className="mt-1.5 text-[11.5px] font-bold text-cyan-600 hover:underline dark:text-cyan-400"
            >
              Hapus pencarian
            </button>
          </div>
        )}
      </nav>

      {/* Footer: profil akun (dikembalikan seperti semula — profil di side menu; Playground tetap terpisah di header) + keluar */}
      <div className={`shrink-0 border-t border-slate-200 dark:border-slate-700/60 ${expanded ? 'p-3' : 'flex flex-col items-center gap-1 p-2'}`}>
        {user ? (
          expanded ? (
            <div className="space-y-1.5">
              <SnowDark block depth={8} className="w-full">
                <div className="flex w-full items-center gap-2.5 rounded-2xl border border-slate-100 bg-slate-50/70 p-2.5 dark:border-slate-700/60 dark:bg-slate-800/50">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center font-display text-[13px] font-extrabold text-white">
                    <UserAvatar user={user} fallbackClassName={`rounded-full ${avatarGrad}`}>{initials}</UserAvatar>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 truncate text-[12.5px] font-bold text-slate-800 dark:text-slate-100">
                      <span className="truncate">{user.name ?? 'User'}</span>
                      {user.plusActive && <Crown className="h-3.5 w-3.5 shrink-0 fill-amber-400 text-amber-400" />}
                    </p>
                    <p className="truncate text-[10.5px] font-semibold text-slate-400 dark:text-slate-500">{user.username ? `@${user.username}` : user.email}</p>
                    <p className="truncate font-display text-[12px] font-extrabold text-cyan-700 dark:text-cyan-400">{rupiah(user.balance)}</p>
                  </div>
                </div>
              </SnowDark>
              {showBrandAmbassadorMenu && (!qMenu || baCocok) && (
                <button
                  onClick={() => { navigate('/brand-ambassador'); onClose(); }}
                  aria-current={pathname.startsWith('/brand-ambassador') ? 'page' : undefined}
                  data-menu-brand-ambassador="true"
                  className={`flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-[13px] font-semibold transition-colors ${
                    pathname.startsWith('/brand-ambassador')
                      ? 'by-menu-text'
                      : 'text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-900/20'
                  }`}
                >
                  <Award className="h-[17px] w-[17px] shrink-0" strokeWidth={2} />
                  Brand Ambassador
                </button>
              )}
              {!hiddenMenuIdSet.has('user:profil') && (
                <button
                  onClick={() => { navigate('/profil'); onClose(); }}
                  className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-[13px] font-semibold text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                >
                  <Settings className="h-[17px] w-[17px] shrink-0" strokeWidth={2} />
                  Profil & Pengaturan
                </button>
              )}
              <button
                onClick={logoutAndHome}
                className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-[13px] font-semibold text-rose-600 transition-colors hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-900/20"
              >
                <LogOut className="h-[17px] w-[17px] shrink-0" strokeWidth={2} />
                Keluar
              </button>
            </div>
          ) : (
            <>
              {showBrandAmbassadorMenu && (
                <button
                  onClick={() => { navigate('/brand-ambassador'); onClose(); }}
                  title="Brand Ambassador"
                  aria-label="Brand Ambassador"
                  aria-current={pathname.startsWith('/brand-ambassador') ? 'page' : undefined}
                  className={railRow(pathname.startsWith('/brand-ambassador'))}
                >
                  <Award className="h-5 w-5" strokeWidth={2} />
                </button>
              )}
              {!hiddenMenuIdSet.has('user:profil') && (
                <button
                  onClick={() => { navigate('/profil'); onClose(); }}
                  title="Profil & Pengaturan"
                  aria-label="Profil & Pengaturan"
                  className="flex h-11 w-11 items-center justify-center rounded-xl font-display text-[12px] font-extrabold text-white transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-cyan-500"
                >
                  <UserAvatar user={user} fallbackClassName={`rounded-xl ${avatarGrad}`}>{initials}</UserAvatar>
                </button>
              )}
              <button
                onClick={logoutAndHome}
                title="Keluar"
                aria-label="Keluar"
                className="flex h-11 w-11 items-center justify-center rounded-xl text-rose-500 transition-colors hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-900/20"
              >
                <LogOut className="h-5 w-5" strokeWidth={2} />
              </button>
            </>
          )
        ) : (
          expanded && (
            <p className="text-center text-[10px] font-medium text-slate-300 dark:text-slate-600">
              {settings.brandName}{settings.brandSuffix} v1.2
            </p>
          )
        )}
      </div>
    </>
  );

  return (
    <>
      {/* Scrim — hanya mobile/tablet */}
      <div
        data-by-scrim="true"
        className={`fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-[3px] transition-opacity duration-300 lg:hidden ${
          isOpen? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
        onClick={onClose}
      />

      {/* ===== DESKTOP: rail ikon ↔ panel side menu — SATU panel yang melebar (bukan dua layer terpisah).
             Mode off: rail 64px (ikon saja). Mode on: melebar 272px (sidebar penuh).
             Kursor masuk ke ikon-ikon menu (mode off) → otomatis terbuka (hover, bukan klik). ===== */}
      <aside
        data-by-side-panel
        onMouseEnter={openOnHover}
        className={`fixed left-0 top-0 z-40 hidden h-full flex-col overflow-hidden border-r border-slate-200 bg-white shadow-none transition-[width,transform] duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] dark:border-slate-700/60 dark:bg-slate-900 lg:flex ${
          isOpen ? 'w-[272px] shadow-2xl shadow-slate-900/20 dark:shadow-black/40' : 'w-16'
        } translate-x-0 visible`}
      >
        {renderPanel(isOpen, 'desktop')}
      </aside>

      {/* ===== MOBILE/TABLET: overlay dari kiri (selalu panel penuh) ===== */}
      <aside
        data-by-side-panel
        className={`fixed left-0 top-0 z-50 flex h-full w-[82%] max-w-[272px] flex-col border-r border-slate-200 bg-white shadow-2xl shadow-slate-900/20 transition-transform duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] dark:border-slate-700/60 dark:bg-slate-900 dark:shadow-black/40 lg:hidden ${
          isOpen? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {renderPanel(true, 'mobile')}
      </aside>
    </>
  );
}
