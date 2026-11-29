/**
 * Snapshot katalog Topup Game — HARD CODE di repo (bukan hasil API tiap kunjungan).
 *
 * KENAPA: grid `/topup` dulu memanggil `action=katalog` setiap kali halaman dibuka.
 * Endpoint itu membaca daftar produk penuh (5.000+ item) di server lalu merangkumnya
 * jadi kelompok game, jadi setiap user yang kembali ke halaman selalu menunggu muat
 * data baru + membebani server (dan bila server lambat, halaman jatuh ke state
 * "Server tidak dapat dihubungi"). Permintaan pemilik 29 Nov 2026: grid kartu
 * di-hardcode dari data produk penuh yang sudah tersedia.
 *
 * SUMBER SNAPSHOT: https://app.boosteryuk.com/api/tokovoucher.php?action=katalog
 *   source: "provider", sumber_katalog: "full", updated_at: "2026-11-29 02:37"
 *   163 kelompok (kanal Topup Game + Voucher Game), diurut penyedia secara alfabetis.
 *
 * PISAH KANAL (permintaan pemilik 29 Nov 2026): halaman Topup Game hanya boleh memuat
 * game (top up diamond/UC/mata uang in-game), sedangkan kategori VOUCHER (nama berawalan
 * "Voucher …" plus isi non-game yang nyasar di katalog game: Wifi ID & Momo Live) pindah
 * ke halaman PPOB `/ppob/voucher`. Pemisahnya `topupKanalVoucher()` di bawah; hasilnya
 * `TOPUP_KATALOG_GAME` (kartu /topup) dan `TOPUP_KATALOG_VOUCHER` (kartu PPOB).
 *
 * LOGO DIPERBAIKI 29 Nov 2026: Blood Strike dulu menunjuk file CDN bernama "Bstation-…"
 * (logo situs streaming, bukan game-nya); Genshin Impact & Zenless Zone Zero tidak punya
 * logo sama sekali. Ketiganya kini memakai ikon resmi dari halaman Play Store masing-masing
 * (play-lh.googleusercontent.com), sama seperti kartu Monster Hunter Outlanders.
 *
 * CARA MEMPERBARUI (bila ada game baru / logo berganti):
 *   1. buka URL di atas, salin isi `groups`;
 *   2. tiap kelompok jadi satu baris di SNAPSHOT: [slug, nama, jumlahProduk, logo];
 *   3. `logo` disimpan RELATIF terhadap CDN_LOGO_TOPUP untuk menghemat ukuran file —
 *      bila URL logo bukan dari CDN itu (mis. play-lh.googleusercontent.com), tulis
 *      URL lengkapnya (diawali "http") dan pemetaan `urlLogo()` membiarkannya apa adanya;
 *   4. perbarui TOPUP_KATALOG_SNAPSHOT_AT.
 *
 * Catatan: harga & kode produk TETAP ditarik live di halaman detail (`/topup/:slug`)
 * lewat proxy server — yang di-hardcode hanya daftar kartu game di halaman indeks,
 * jadi pesanan tidak pernah memakai harga/kode basi.
 */
import { TOPUP_GAMES } from './topupGames';

/** Awalan CDN tempat logo game disimpan (hemat ~40 karakter per baris snapshot). */
export const CDN_LOGO_TOPUP = 'https://cdn.aplikasikreasi.id/uploads/';

/** Kapan snapshot ini diambil dari katalog penuh (untuk jejak pembaruan). */
export const TOPUP_KATALOG_SNAPSHOT_AT = '2026-11-29 02:37';

export type KatalogTopupItem = {
  slug: string;
  nama: string;
  /** Jumlah varian produk yang tersedia untuk game ini (dipakai sebagai keterangan kartu). */
  jumlah: number;
  /** URL logo resmi; kosong = kartu memakai ikon gamepad netral. */
  logo: string;
};

/* [slug, nama, jumlahProduk, logo(relatif terhadap CDN_LOGO_TOPUP atau URL penuh)] */
const SNAPSHOT: [string, string, number, string][] = [
  ['afk-journey', 'AFK Journey', 9, 'tokovoucher/2024/11/unnamed-19f23172a36dfedb132b1254d7db6304.jpg'],
  ['aniimo', 'ANIIMO', 2, 'tokovoucher/2026/09/ANIIMO-eab4eef81426b4342bc28ecdf8e4c9bd.JPG'],
  ['au2-mobile', 'AU2 Mobile', 8, 'undefined/2024/04/AU2-Mobile-ID-81270c826b6d3ebd2b4203df0672a94c.png'],
  ['ace-racer', 'Ace Racer', 6, 'undefined/2024/04/Ace-Racer-fda26446469b7ec9d56793e285957ab9.jpg'],
  ['arena-breakout', 'Arena Breakout', 18, 'undefined/2024/04/Arena-Breakout-de1e0d85e714acce9750110b80e862b3.jpg'],
  ['arena-of-valor-aov', 'Arena Of Valor (AOV)', 15, 'undefined/2024/04/AOV-Arena-Of-Valor-Flat-logo-Designs-3e00b79489ca49f899e5bc6e9c589d0c.jpg'],
  ['auto-chess', 'Auto Chess', 8, 'undefined/2024/04/Auto-Chess-761fc1337da63bd8382ac004accdc96a.png'],
  ['be-the-king', 'Be The King', 12, 'undefined/2024/04/Be-The-King-94b1ec1be0043c8ffce140220fcb733c.jpg'],
  ['black-clover-m', 'Black Clover M', 14, 'undefined/2024/04/Black-Clover-M-e306e859ecdfc6d8b802802f6055c9c9.jpg'],
  ['bleach-mobile-3d', 'Bleach Mobile 3D', 15, 'undefined/2024/04/Bleach-Mobile-3D-1f517263dca4a9173c85f9c7ef5853b7.jpg'],
  ['blood-strike', 'Blood Strike', 25, 'https://play-lh.googleusercontent.com/ceJ6Da2LHBtlGJBIzMb_qo3O6aLV-nToPUZZEq18Z2DdV95qx9irRKtyK8kR8G7VDdkfnpswAic3gUwOyl8V'],
  ['cabal-infinite-combo-sea', 'Cabal Infinite Combo SEA', 4, 'tokovoucher/2024/12/download-4f3664ab81d2d2ca2f098000558c455b.jpeg'],
  ['call-of-duty-mobile', 'Call of Duty Mobile', 52, 'undefined/2024/04/cod-2717af80b56f5010f23803b39fe41267.jpg'],
  ['captain-tsubasa-ace', 'Captain Tsubasa : Ace', 9, 'undefined/2024/04/Captain-Tsubasa-Ace-26808ac3e329828b13fdbbc4f50a4213.jpg'],
  ['cloud-song', 'Cloud Song', 9, 'undefined/2024/04/Cloud-Song-fe4ed136773c8acf74ed9b1090373f55.webp'],
  ['conquer-online', 'Conquer Online', 7, 'undefined/2024/04/Conquer-Online-faaaa3a5b2d8d1d2e4d4b69d53d9b030.jpg'],
  ['crossfire-legends', 'Crossfire Legends', 14, 'tokovoucher/2026/02/Crossfire-Legends-54fb8b65e7d3cbeb62591c67e4c1672d.webp'],
  ['crystal-of-atlan', 'Crystal Of Atlan', 9, 'tokovoucher/2025/06/Crystal-Of-Atlan-02a32b8d2f60030f707468c4008ed0d3.jpg'],
  ['delta-force', 'Delta Force', 26, 'tokovoucher/2024/12/Delta_Force-175ec53567f87aa3b214ff440fe3128b.png'],
  ['dragon-nest-m-classic', 'Dragon Nest M: Classic', 7, 'tokovoucher/2025/08/dragon-nest-m-classic-630b2ac410b36bcbbc03da49fe15ea71.jfif'],
  ['dragon-raja', 'Dragon Raja', 29, 'undefined/2024/04/Dragon-Raja-de-Archosaur-Games-34c4afe8333176caa107bb7f04bb3126.jpg'],
  ['dragonheir-silent-gods', 'Dragonheir: Silent Gods', 24, 'undefined/2024/06/dragonheir-c3148509912297ef35900dd63c5ef810.jpg'],
  ['duet-night-abyss', 'Duet Night Abyss', 6, 'tokovoucher/2026/02/duet-abys-519980c65e28cfdfc3950d907ddc2b34.webp'],
  ['ea-sports-fc-mobile', 'EA Sports Fc Mobile', 14, 'undefined/2024/04/ea-sport-fc-mobile-4d053716d562c1a8906b28342aa117d6.png'],
  ['echocalypse', 'Echocalypse', 7, 'undefined/2024/04/Echocalypse-094c88a4617fc5513936697c018aa21b.jpg'],
  ['eggy-party', 'Eggy Party', 9, 'undefined/2024/04/Eggy-Party-b60e150eb2f561f724e4af6323dec51a.png'],
  ['ensemble-stars-music', 'Ensemble Stars Music', 8, 'undefined/2024/04/ensemble-Stars-Music-9aee0f54b8b07fc2d9f95950779611bc.jpg'],
  ['eudemons-online', 'Eudemons Online', 7, 'undefined/2024/04/Eudemons-Online-113500524be2205d80108230eb06dc74.webp'],
  ['evolution-2-battle-for-utopia', 'Evolution 2: Battle for Utopia', 11, 'tokovoucher/2025/04/evolution-2-06c8bd840de565bcf13a7fc5b7b82b25.jpeg'],
  ['farlight-84', 'Farlight 84', 15, 'undefined/2024/04/Farglight-84-9dab4e5f9c518f6ae1e3f4c34c225bc1.jpg'],
  ['flash-party', 'Flash Party', 8, 'tokovoucher/2025/04/flash-party-c31d72411ec76bb1ad3c46f7ea834005.png'],
  ['football-master-2', 'Football Master 2', 8, 'undefined/2024/04/Football-Master-2-302f9d97b18c50917ef4acdcf7077f97.png'],
  ['free-fire', 'Free Fire', 229, 'undefined/2024/04/free-fire-583536c2309daa07cfe1a7b932e98b9f.jpg'],
  ['gangstar-mirage-city', 'Gangstar Mirage City', 6, 'tokovoucher/2026/08/gangstar-787a60ac47d1f6d2bda2a073c6532c0f.jpg'],
  ['garena-undawn', 'Garena Undawn', 31, 'undefined/2024/04/Garena-Undawn-e1b0590f18ef0bff096f692a6ebf5484.png'],
  ['ghost-story', 'Ghost Story', 11, 'tokovoucher/2026/08/Ghost-story-8bfe23f5f79350346701b7676e8aaa4c.png'],
  ['goddess-of-victory-nikke', 'Goddess of Victory : Nikke', 10, 'undefined/2024/04/Goddess-Of-Victory-Nikke-690f0cdf6c2227850d297d11c14b0387.jpg'],
  ['growtopia', 'Growtopia', 7, 'undefined/2024/04/Growtopia-f931776c04e6e8312b8df78ae414dea9.jpg'],
  ['guns-of-glory', 'Guns of Glory', 5, 'undefined/2024/07/guns-of-glory-c9c212a976eb24883a7131085051e7a4.jpg'],
  ['hago', 'Hago', 47, 'undefined/2024/04/Hago--Festa,-Conversa,-jogos-de-HAGO-Singapore…-d445e7c73bb891cbccbefc44497d77c5.jpg'],
  ['haikyu-fly-high', 'Haikyu Fly High', 23, 'tokovoucher/2025/08/haikyu-139b53922c29ba0167c198428ea0fc08.jpeg'],
  ['harry-potter', 'Harry Potter', 8, 'undefined/2024/04/Harry-Potter-c734b82971c72b55534282818e77ac6b.jpg'],
  ['hatsune-miku-colorful-stage', 'Hatsune Miku Colorful Stage', 8, 'undefined/2024/04/Hatsune-Miku-Colorful-Stage-69d5d73bc193b01e8d41b0f9bb1f578d.webp'],
  ['hello-cafe-dream-cafe', 'Hello Cafe : Dream Cafe', 9, 'tokovoucher/2024/09/hello-cafe-e7c01ef2ae2039fffa728659b42d8699.jpg'],
  ['heroes-evolved', 'Heroes Evolved', 7, 'undefined/2024/04/Heroes-Evolved-78141128b3236eff2aa697a0caa8d9d0.png'],
  ['honkai-star-rail', 'Honkai Star Rail', 15, 'undefined/2024/04/Honkai-Impact-3-1270f63318b4bd116a08b935f727ea73.jpg'],
  ['honor-of-kings', 'Honor of Kings', 19, 'undefined/2024/04/Honor-Of-Kings-9094b924b8d69e6282a3e3208cbd4f40.jpg'],
  ['hyper-front', 'Hyper Front', 6, 'undefined/2024/04/Hyper-Front-09e11599dfa2419fe4265858bdb2ebee.png'],
  ['identity-v', 'Identity V', 3, 'undefined/2024/04/Identity-V-b5962e4eb71149d02cc274de71fa4b20.jpg'],
  ['idle-legends', 'Idle Legends', 7, 'undefined/2024/04/Idle-Legends-43ba298fe65fa7cd42010dbbb2db7b80.png'],
  ['jade-legends', 'Jade Legends', 10, 'undefined/2024/04/Jade-Legends-99e99db4dccd0a187f6b0e4a3447cd0a.webp'],
  ['jujutsu-kaisen-phantom-parade', 'Jujutsu Kaisen Phantom Parade', 19, 'tokovoucher/2026/03/jujutsu-6b0ee92fe2595ae7b50ee9a150ea785d.png'],
  ['king-choice', 'King Choice', 12, "undefined/2024/04/King's-Choice-bfa047d8c44c2576c8043a3dd5952ca9.jpg"],
  ['king-of-avalon', 'King of Avalon', 5, 'tokovoucher/2024/08/king-of-avalon-e326f2378d2fa9811ef9ba59918fb6f8.png'],
  ['kurokos-basketball-sr', 'Kurokos Basketball SR', 6, 'tokovoucher/2026/06/kurokos-9815a02ab4633fec10caa0f7e064aed8.png'],
  ['laplace-m', 'Laplace M', 32, 'undefined/2024/04/Laplace-M-8c9870560c36bd1f2d324aeb3f3f6107.png'],
  ['last-hunter-k-seoul', 'Last Hunter K: Seoul', 6, 'tokovoucher/2026/06/last-hunter-k-seoul-5551f259573117fcb25016e5c0c94ef7.png'],
  ['league-of-legends-pc', 'League Of Legends PC', 6, 'undefined/2024/04/League-Of-Legends-PC-20f89f5d38a2e3b1a966a442ba674e8c.webp'],
  ['league-of-legends', 'League of legends', 6, 'undefined/2024/04/League-of-Legends---España-04b3b5693396a6c3e7691276da3c2f81.jpg'],
  ['legends-of-runeterra', 'Legends of Runeterra', 24, 'undefined/2024/04/Legends-of-Runeterra-7f3ef4906c56e817870ab0f6491d4887.jpg'],
  ['life-after', 'Life After', 8, 'undefined/2024/04/Life-After-89ffe3f7d85ed0f3e57db248467f4c83.png'],
  ['life-makeover', 'Life Makeover', 9, 'undefined/2024/04/Life-Makeover-8c40a052a10d632cd7fe19034ce89ab5.jpg'],
  ['light-of-thel', 'Light of Thel', 11, 'undefined/2024/04/light-of-thel-b7ea7ef58a79dc266bf2975492c6d5e1.png'],
  ['likee', 'Likee', 10, 'undefined/2024/05/LIKEE-c4df5c941b5288141cf963c5a674a980.JPG'],
  ['lineage2m', 'Lineage2M', 53, 'tokovoucher/2025/06/LINEAGE2M-e021ae05b61c9b3735dbec971d6536f6.jpeg'],
  ['lokapala', 'Lokapala', 10, 'undefined/2024/04/Lokapala-23d317912d5104a4a43fa549aa5f28c9.png'],
  ['lords-mobile', 'Lords Mobile', 18, 'undefined/2024/04/Lords-Mobile-5183c3078f9435bbaec8081517de7295.jpg'],
  ['love-and-deepscape', 'Love And Deepscape', 9, 'undefined/2024/07/LOVE-AND-DEEPSPACE-117640e76eebe5b4c2c462d1b86308ff.jpg'],
  ['love-nikki', 'Love Nikki', 17, 'undefined/2024/04/Love-Nikki-5f3458070920a2f4dfa9408bb839275f.jpg'],
  ['ludo-club', 'Ludo Club', 20, 'undefined/2024/04/Ludo-Club-aea92b981efe3d014dba2602af6cfa3a.png'],
  ['luna-m-id', 'Luna M : ID', 30, 'tokovoucher/2026/02/luna-m-id-2d31b209f519c75471f82223617a6a2d.png'],
  ['mu-origin-2', 'MU Origin 2', 32, 'undefined/2024/04/MU-Origin-2-4b0b3a18f3da39998f3f949237dc2759.jpg'],
  ['mu-origin-3', 'MU Origin 3', 6, 'undefined/2024/04/MU-Origin-3-1e478d235e5f1b176ce6b0f9afadd74c.png'],
  ['magic-chess-go-go', 'Magic Chess GO GO', 28, 'tokovoucher/2025/02/magic-chess-65adb7bb48c5ba351bef5f2d3da170b0.webp'],
  ['mangatoon', 'MangaToon', 5, 'undefined/2024/04/MangaToon-edb9ad5f91e45eaa76740c7b9042e343.jpg'],
  ['marvel-duel', 'Marvel Duel', 6, 'tokovoucher/2024/08/maxresdefault-793370c5e913f0e44a0a9ada86f3acf6.jpg'],
  ['marvel-rivals', 'Marvel Rivals', 6, 'tokovoucher/2026/05/Marvel-Rivals-e8674bb314fcc854923a7fa88942659b.webp'],
  ['metal-slug-awakening', 'Metal Slug : Awakening', 28, 'undefined/2024/04/Metal-Slug--Awakening-45f7c1fa0e517e7a00c6b16b40a2ad0a.png'],
  ['mirage-perfect-skyline', 'Mirage Perfect Skyline', 8, 'undefined/2024/04/Mirage-Perfect-Skyline-94c309a860da1a3dba9fe2841fca3c41.png'],
  ['mobile-legends', 'Mobile Legends', 123, 'undefined/2024/04/ml-70897900eebfecf11828d8c11e300c47.jpg'],
  ['modern-warships', 'Modern Warships', 20, 'tokovoucher/2026/03/modern-warships-87bb1d6544e43823b0ef6ab14251548e.jpg'],
  ['momo-live-cn', 'Momo Live 陌陌币 (CN)', 7, 'tokovoucher/2025/08/momo-live-99c2cdc9238f41508f550fccb212f610.jpg'],
  ['monster-hunter-outlanders', 'Monster Hunter Outlanders', 7, 'https://play-lh.googleusercontent.com/ZPNpOwGr2MKvcICAPsduTVDJNOQRMUcrzr1X30WlKLV-GdIIbRTNQFiyemLkuLMx_t3Jfeovf8Qo38DglZY6'],
  ['moonlight-blade-m', 'Moonlight Blade M', 27, 'undefined/2024/05/logo-47f34daf101793b890bd89146542b2a3.png'],
  ['naruto-shippuden', 'Naruto Shippuden', 4, 'undefined/2024/04/Naruto-Slugfest-e96ba275c0dcceea9148adc0c70d82bf.webp'],
  ['never-after', 'Never After', 17, 'undefined/2024/04/Never-After-ac29a030f37447fbf4bb0b76c64408d6.png'],
  ['omega-legends', 'Omega Legends', 6, 'undefined/2024/04/Omega-Legends-d282d1a4389183ecc33f529089ccc820.jpg'],
  ['one-punch-man', 'One Punch Man', 6, 'undefined/2024/04/One-Punch-Man-874b2d15f30bbfcb37b32fce771647ed.png'],
  ['onmyoji-arena', 'Onmyoji Arena', 6, 'tokovoucher/2026/05/Onmyoji-Arena-e689-original-5b6473de8a16bda84cfb868636f6d043.png'],
  ['pubg-mobile', 'PUBG Mobile', 45, 'undefined/2024/04/pubg-7b5b8341211ac6d0e172ead69e187b7e.jpg'],
  ['persona-5-the-phantom-x', 'Persona 5 The Phantom X', 6, 'tokovoucher/2026/02/Persona-5-The-Phantom-X-logo-45dcf2dbad281a3d6506cf338daf3b85.png'],
  ['point-blank', 'Point Blank', 14, 'undefined/2024/04/pb-d134fd0d5945a47b055c06ed99108f56.jpg'],
  ['pool-city-8-ball', 'Pool City - 8 Ball', 12, 'tokovoucher/2026/08/POOL-CITY-a6b95232f83782c390ac6aa12417a503.png'],
  ['project-entropy', 'Project Entropy', 7, 'undefined/2024/04/Project-Entropy-d9a082c9d90d92674977bc75538d5d20.png'],
  ['punishing-gray-raven', 'Punishing Gray Raven', 16, 'undefined/2024/04/Punishing-Gray-Raven-032bf0ece1e130775755d7e9079f5d6a.jpg'],
  ['pure-sniper', 'Pure Sniper', 6, 'tokovoucher/2026/10/pure-sniper-7bc3773a6c309294ac8d2c4af5dff48c.jpg'],
  ['rf-online-next-link', 'RF Online Next [Link]', 10, 'tokovoucher/2026/07/rf-online-next-wqyam-8b6b75bbe1db25577b6d5937c382e1c6.jpg'],
  ['racing-master', 'Racing Master', 17, 'tokovoucher/2025/03/Thumbnail-RacingMasterr-1b88150589839f65fe851fa15a068a93.webp'],
  ['ragnarok-m-classic', 'Ragnarok M Classic', 11, 'tokovoucher/2025/05/unnamed-df391bda2351b365520b85735b84c32e.webp'],
  ['ragnarok-m-eternal-love', 'Ragnarok M Eternal Love', 15, 'undefined/2024/04/Ragnarok-M_-Eternal-Love-6ca3f54aa9aaa9ac96b0cc83c2505460.jpg'],
  ['ragnarok-origin', 'Ragnarok Origin', 27, 'undefined/2024/04/Ragnarok-Origin-Global-a60a9d6dd61308640ac0d9997b3bee9a.png'],
  ['ragnarok-the-new-world', 'Ragnarok The New World', 65, 'tokovoucher/2026/07/ragnarok-tnw-ed7400526db7d82b641859d46175eb80.png'],
  ['ragnarok-x-next-generation', 'Ragnarok X: Next Generation', 30, 'tokovoucher/2024/12/ragnarokxnextlogolotkeys-FC80.png-6107056ca0c6b47798ed722f471c73e2.webp'],
  ['rainbow-six-mobile', 'Rainbow Six Mobile', 12, 'tokovoucher/2026/05/Rainbow-Six-Mobile-ef76142854811d1fad485ad157d97da6.png'],
  ['revelation-infinite-journey', 'Revelation Infinite Journey', 35, 'undefined/2024/04/8140_1678067432-04825b94238323b0b66750ac6a25ab21.jpg'],
  ['roblox', 'Roblox', 25, 'undefined/2024/04/Roblox-124e1fe5cda8c8d6334d653659dc6356.png'],
  ['rules-of-survival-mobile', 'Rules Of Survival Mobile', 8, 'undefined/2024/04/Rules-Of-Survival-Mobile-9426199475f7d9b4a123b1097c12c92c.jpg'],
  ['rush-royale', 'Rush Royale', 15, 'tokovoucher/2025/09/rush-royale-button-1744029384656-624a6b583639bfca8dc2695d37de2fb6.jpg'],
  ['saint-seiya-awakening', 'Saint Seiya : Awakening', 8, 'undefined/2024/04/Saint-Seiya-Awakening-b18fb4eb8169f264cbcd146c4970ed34.jpg'],
  ['sausage-man', 'Sausage Man', 8, 'undefined/2024/04/Sausage-Man-ef05d79ba859e7be31c6aaf22b8d1eb5.jpg'],
  ['seal-m-sea', 'Seal M Sea', 8, 'undefined/2024/04/seal-m-sea-46f44a57c4131f715d6bf661cee6a1e9.png'],
  ['sega-football-club-champions', 'Sega Football Club Champions', 8, 'tokovoucher/2026/02/sega-football-club-champions-c98f4c57358076f2b0cc53c58f29a10f.avif'],
  ['soul-land-new-world', 'Soul Land New World', 14, 'tokovoucher/2025/05/soul-8f100e0b8c6c917051776dfe42c84356.jpg'],
  ['speed-drifters', 'Speed Drifters', 7, 'undefined/2024/04/Speed-Drifters-5bd9f43cdfe405804067c76c7e176a86.jpg'],
  ['state-of-survival-zombie-war', 'State of Survival Zombie War', 9, 'undefined/2024/04/State-Of-Survival-Zombie-War-7f3133aa5511e158c4870868d7793d54.jpg'],
  ['super-sus', 'Super Sus', 11, 'undefined/2024/04/Super-SUS-49a67e31a13ddda233b66f528e230cce.jpg'],
  ['tarisland', 'Tarisland', 9, 'undefined/2024/06/TARISLAND-6c8f4d13d04956cbae9ccfceb931ebc5.png'],
  ['teamfight-tactics-mobile', 'Teamfight Tactics Mobile', 6, 'undefined/2024/04/Teamfight-Tactics-Mobile-87114bf30387541ec2b0dd21e5d2510d.webp'],
  ['the-ants-underground-kingdom', 'The Ants : Underground Kingdom', 10, 'undefined/2024/04/The-Ants-Underground-Kingdom-86dce7d74d2692ff4856a782c1428d5b.jpg'],
  ['the-moonlit-oath', 'The Moonlit Oath', 7, 'tokovoucher/2026/01/the-moonlit-oath-cb02998de60abd9d0edd1555a8573081.webp'],
  ['tom-and-jerry-chase', 'Tom and Jerry: Chase', 8, 'undefined/2024/04/Tom-and-Jerry_-Chase-45b3b380d93ae327681d846329128635.jpg'],
  ['tomb-busters', 'Tomb Busters', 13, 'tokovoucher/2026/07/tumb-busters-3259004592e07bb4090cedf01fb61b89.jpg'],
  ['top-eleven', 'Top Eleven', 5, 'undefined/2024/04/Top-Eleven-f4647dfddbb7182a2553dd3abc17af0a.jpg'],
  ['v-last-z-survival-shooter', 'V.Last Z: Survival Shooter', 8, 'tokovoucher/2025/09/Last-Z-Survival-Shooter-02ff7096f683b62271baec9d6bb50b1b.jpg'],
  ['valorant', 'Valorant', 29, 'undefined/2024/04/Valorant-234e762ca555d97cf8dfc987fc2a2ae5.jpg'],
  ['voucher-arena-breakout', 'Voucher Arena Breakout', 6, 'undefined/2024/04/Arena-Breakout-de1e0d85e714acce9750110b80e862b3.jpg'],
  ['voucher-blizzard', 'Voucher Blizzard', 5, 'undefined/2024/04/Blizzard-Gift-Card-42104b1ecd462ef5b7baead1fc1df07d.webp'],
  ['voucher-cherry-credits', 'Voucher Cherry Credits', 3, 'tokovoucher/2025/09/cherry-5e15695b443af9cdbb22609a8e4b5084.webp'],
  ['voucher-clash-of-clans', 'Voucher Clash of clans', 16, 'undefined/2024/04/Clash-Of-Clans-63d06dcc3429a70228411718eef4ffbb.jpg'],
  ['voucher-crystal-of-atlan', 'Voucher Crystal Of Atlan', 8, 'tokovoucher/2025/06/Crystal-Of-Atlan-02a32b8d2f60030f707468c4008ed0d3.jpg'],
  ['voucher-ea-sports-fc-mobile', 'Voucher EA Sports Fc Mobile', 14, 'undefined/2024/04/ea-sport-fc-mobile-4d053716d562c1a8906b28342aa117d6.png'],
  ['voucher-eudemons-online', 'Voucher Eudemons Online', 1, 'undefined/2024/04/Eudemons-Online-113500524be2205d80108230eb06dc74.webp'],
  ['voucher-garena-shell', 'Voucher Garena Shell', 4, 'undefined/2024/04/Garena-Shell-b8d3493c514cf7ec293043398f43809b.webp'],
  ['voucher-gocash', 'Voucher Gocash', 8, 'tokovoucher/2025/09/go-375a0027a9861cb5721d965352a30ede.jpeg'],
  ['voucher-google-play', 'Voucher Google Play', 8, 'undefined/2024/04/Google-Play-47dacac6e307e3959fc74420a0553e06.png'],
  ['voucher-hbo-go', 'Voucher HBO GO', 1, 'tokovoucher/2025/09/hbo-bd8918387aceb30b54b8e77960fcaeee.jpeg'],
  ['voucher-heroes-evolved', 'Voucher Heroes Evolved', 6, 'undefined/2024/04/Heroes-Evolved-78141128b3236eff2aa697a0caa8d9d0.png'],
  ['voucher-karma-koin', 'Voucher Karma Koin', 3, 'tokovoucher/2025/08/KARMA-KOIN-15c31c3b37a64aef044232e60c056bef.JPG'],
  ['voucher-line', 'Voucher LINE', 6, 'tokovoucher/2025/09/Lets-Get-Rich-59c6c17efe6ea402666e53628275aa5e.jpg'],
  ['voucher-last-war-survival', 'Voucher Last War Survival', 8, 'tokovoucher/2025/09/Last-War-Survival-bc4a5ccfa61f001f928a52fe56700e77.jpg'],
  ['voucher-lords-mobile', 'Voucher Lords Mobile', 8, 'tokovoucher/2025/09/lord-mobile-0795a2279f7492c27989358cd04ce1b9.jpg'],
  ['voucher-megaxus-mi-cash', 'Voucher Megaxus Mi-Cash', 5, 'undefined/2024/04/Megaxus-Mi-Cash-5c05ccf5055937434597618335a176e7.jpg'],
  ['voucher-netease-pay', 'Voucher Netease Pay', 8, 'tokovoucher/2026/01/netease-pay-28bfc93adf2e0327bb68e68ae0d16fee.avif'],
  ['voucher-nintendo', 'Voucher Nintendo', 5, 'undefined/2024/04/Nintendo-fd1108b51f1c3e6c534d45d89904a72f.png'],
  ['voucher-pc-game-pass', 'Voucher PC Game Pass', 1, 'tokovoucher/2026/09/pc-game-pass-2d3ff0d5ce96079fa146dca279273105.jpg'],
  ['voucher-play-station', 'Voucher Play Station', 13, 'undefined/2024/04/Play-Station-495ca87bffc1a63802e504908527c04d.png'],
  ['voucher-pokemon-go', 'Voucher Pokemon GO', 8, 'tokovoucher/2025/09/go-09d07a9f729f9e42bacb0de02c2f8e39.png'],
  ['voucher-razer-gold', 'Voucher Razer Gold', 4, 'undefined/2024/04/Razer-Gold-07c49d0f40224f59e00c8973aefa06aa.webp'],
  ['voucher-riot-cash', 'Voucher Riot Cash', 4, 'tokovoucher/2025/09/riot-9a4cf60316797fb828bb3b556b898dad.jpeg'],
  ['voucher-rise-of-kingdom', 'Voucher Rise of Kingdom', 8, 'tokovoucher/2025/09/Rise-of-Kingdom-d188602500d07dda9542394272534964.jpg'],
  ['voucher-steam-wallet', 'Voucher Steam Wallet', 40, 'undefined/2024/04/Steam-Wallet-e8ffa4bef5e382d727e6e30808a21c34.jpg'],
  ['voucher-stumble-guys', 'Voucher Stumble Guys', 6, 'undefined/2024/04/Stumble-Guys-fa31c867edb9bcd5aa86dfddf76a3111.png'],
  ['voucher-valorant', 'Voucher Valorant', 6, 'undefined/2024/04/Valorant-234e762ca555d97cf8dfc987fc2a2ae5.jpg'],
  ['voucher-wave-game', 'Voucher Wave Game', 5, 'tokovoucher/2025/09/wave-game-de2a9a3cc9d7afac60bf86aae8023d3a.webp'],
  ['voucher-xbox', 'Voucher Xbox', 6, 'tokovoucher/2024/08/xbox-bfc2165dc3445c48e8619e2826365ae8.jpg'],
  ['voucher-efootball', 'Voucher eFootball', 22, 'undefined/2024/04/EFootball-2024-1fa7fe362e3fb394b9bd5f94bff22fdf.jpg'],
  ['werewolf-party-game', 'Werewolf (Party Game)', 24, 'undefined/2024/04/Werewolf-(Party-Game)-1bafb0c6a0f3a9ffb0817c4388e02cc3.jpg'],
  ['where-winds-meet', 'Where Winds Meet', 11, 'tokovoucher/2026/01/WHERE-WINDS-MEET-b04ff4ea8bec7369345fb69119d3a232.webp'],
  ['wifi-id', 'Wifi ID', 3, 'undefined/2024/04/Wifi-ID-25d2cbe60baa57552dac2101728656c5.jpg'],
  ['wuthering-waves', 'Wuthering Waves', 6, 'tokovoucher/2024/09/unnamed-cb2f33ce69de407a3179e486209bc4b7.png'],
  ['ys-6-mobile', 'Ys 6 Mobile', 8, 'undefined/2024/04/Ys-6-Mobile-55a3855f1605e490acb84caeb6f82d83.webp'],
  ['zepeto', 'Zepeto', 14, 'undefined/2024/04/Zepeto-0b8c1a9f2ca43bfc00a2c2fef0d5b49a.jpg'],
  ['zombie-state-fps-shooting', 'Zombie State: FPS Shooting', 9, 'tokovoucher/2025/03/zombie-state-1c17f4d5bf397bfa938472c3eaf2194b.webp'],
];

/** Logo relatif dipetakan ke URL CDN; URL absolut (mis. googleusercontent) dibiarkan. */
const urlLogo = (logo: string) => (!logo ? '' : logo.startsWith('http') ? logo : CDN_LOGO_TOPUP + logo);

/**
 * Kartu game untuk grid `/topup`: snapshot katalog penuh + game yang sudah punya
 * halaman detail & sitemap di repo tetapi belum masuk snapshot (mis. Genshin Impact,
 * Zenless Zone Zero) supaya tidak ada halaman yatim. Urutan mengikuti urutan katalog
 * (alfabetis peka kapital, sama seperti sebelumnya).
 */
/**
 * Logo resmi untuk kartu yang TIDAK ada di katalog live tetapi halamannya sudah ada di
 * repo (Genshin Impact & Zenless Zone Zero): ikon aplikasi dari halaman Play Store
 * masing-masing, diambil 29 Nov 2026 supaya kartu tidak lagi tampil tanpa gambar.
 */
const LOGO_KARTU_TAMBAHAN: Record<string, string> = {
  'genshin-impact': 'https://play-lh.googleusercontent.com/YQqyKaXX-63krqsfIzUEJWUWLINxcb5tbS6QVySdxbS7eZV7YB2dUjUvX27xA0TIGtfxQ5v-tQjwlT5tTB-O',
  'zenless-zone-zero': 'https://play-lh.googleusercontent.com/N8j-t_IXvDvqFzN3U_19OJPIyAHHgljwVa7TMyCYpdRXRykalU3HKq9u9oPnzDXEkUOX1yyuX16yuWNDrUC_Uw',
};

export const TOPUP_KATALOG: KatalogTopupItem[] = (() => {
  const punya = new Set(SNAPSHOT.map((b) => b[0]));
  const daftar: KatalogTopupItem[] = SNAPSHOT.map(([slug, nama, jumlah, logo]) => ({
    slug,
    nama,
    jumlah,
    logo: urlLogo(logo),
  }));
  for (const g of TOPUP_GAMES) {
    if (!punya.has(g.slug)) daftar.push({ slug: g.slug, nama: g.nama, jumlah: 0, logo: LOGO_KARTU_TAMBAHAN[g.slug] || '' });
  }
  return daftar.sort((a, b) => (a.nama < b.nama ? -1 : a.nama > b.nama ? 1 : 0));
})();

/**
 * Apakah kelompok ini kategori VOUCHER (bukan top up game)? Penandanya nama kelompok
 * berawalan "Voucher …" (kanal Voucher Game penyedia: Google Play, Steam Wallet, Razer
 * Gold, PlayStation, Xbox, …) plus dua isi non-game yang ikut terbawa katalog game
 * (Wifi ID = voucher internet, Momo Live = koin live streaming). Roblox sengaja TETAP
 * game: produknya Robux untuk game Roblox dan memang diminta tampil di Topup Game.
 */
export const TOPUP_SLUG_NON_GAME = new Set(['wifi-id', 'momo-live-cn']);
export const topupKanalVoucher = (slug: string): boolean =>
  slug.startsWith('voucher-') || TOPUP_SLUG_NON_GAME.has(slug);

/** Kartu khusus halaman Topup Game: hanya game, tanpa kategori voucher. */
export const TOPUP_KATALOG_GAME = TOPUP_KATALOG.filter((g) => !topupKanalVoucher(g.slug));

/** Kartu khusus halaman PPOB "Voucher Game": voucher & hiburan digital. */
export const TOPUP_KATALOG_VOUCHER = TOPUP_KATALOG.filter((g) => topupKanalVoucher(g.slug));

/** Jumlah kartu game dibulatkan ke puluhan terdekat (dipakai di copy "130+ judul"). */
export const TOPUP_GAME_DIBULATKAN = Math.floor(TOPUP_KATALOG_GAME.length / 10) * 10;

/** Total varian produk game (dipakai di copy penunjuk skala katalog). */
export const TOPUP_GAME_TOTAL_PRODUK = TOPUP_KATALOG_GAME.reduce((n, g) => n + (g.jumlah || 0), 0);

/** Jumlah kartu voucher dibulatkan ke puluhan terdekat (dipakai di copy halaman PPOB). */
export const TOPUP_VOUCHER_DIBULATKAN = Math.floor(TOPUP_KATALOG_VOUCHER.length / 10) * 10;

/** Total varian produk voucher (dipakai di copy halaman PPOB). */
export const TOPUP_VOUCHER_TOTAL_PRODUK = TOPUP_KATALOG_VOUCHER.reduce((n, g) => n + (g.jumlah || 0), 0);
