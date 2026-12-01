import time
import requests

API_KEY = "db92f33039b2b20fb443cd6f225f438d"
TOKEN = "ATTA7e228eacf7830f1329435474b2d4459266534a750932e534da055eae3c97f950C4DC36AB"
SHORT_LINK = "tROvoSxz"
BASE_URL = "https://api.trello.com/1"
AUTH = {"key": API_KEY, "token": TOKEN}


def req(method, path, json_body=None, **params):
    time.sleep(0.07)
    res = requests.request(
        method,
        f"{BASE_URL}{path}",
        params={**AUTH, **params},
        json=json_body,
    )
    if not res.ok:
        raise RuntimeError(f"Trello Xətası [{method} {path}] ({res.status_code}): {res.text}")
    return res.json()


# 1. Lövhənin daxili 24 simvollu ID-sini al və adını yenilə
board = req("GET", f"/boards/{SHORT_LINK}")
BOARD_ID = board["id"]
req("PUT", f"/boards/{BOARD_ID}", name="CodeClash — Tam Layihə İdarəetmə Lövhəsi")
print("1/4 Mövcud sütunlar, kartlar və etiketlər sıfırlanır...")

# 2. Köhnə sütunları və etiketləri sil/arxivlə
for lst in req("GET", f"/boards/{BOARD_ID}/lists"):
    req("PUT", f"/lists/{lst['id']}/closed", value="true")

for lbl in req("GET", f"/boards/{BOARD_ID}/labels"):
    req("DELETE", f"/labels/{lbl['id']}")

# 3. Şəkildəki 6 klassik mərhələ sütununu yarat
print("2/4 6 mərhələli Kanban sütunları yaradılır...")
list_names = ["Backlog", "To Do", "In Progress", "Review", "Test", "Done"]
lists = {}
for name in list_names:
    created = req("POST", "/lists", name=name, idBoard=BOARD_ID, pos="bottom")
    lists[name] = created["id"]

# 4. Rəngli etiketləri yarat
print("3/4 Rəngli texniki etiketlər yaradılır...")
label_specs = {
    "Frontend": "blue",
    "Backend": "green",
    "Supabase / DB": "purple",
    "Təhlükəsizlik": "red",
    "Mobil UX": "orange",
    "Turnir": "yellow",
    "DevOps": "sky",
    "UI / Dizayn": "pink",
}
labels = {}
for name, color in label_specs.items():
    created = req("POST", "/labels", name=name, color=color, idBoard=BOARD_ID)
    labels[name] = created["id"]

# 5. Sıfırdan bütün mərhələlər üzrə 27 detallı kart
print("4/4 27 detallı kart və yoxlama siyahıları yaradılır...")

cards = [
    # ==================== BACKLOG (6 kart) ====================
    {
        "title": "Çoxdilli kod icrası (JavaScript və C++ dəstəyi)",
        "list": "Backlog",
        "labels": ["Backend", "Frontend", "Turnir"],
        "cover": "blue",
        "desc": "### Məqsəd\nPython ilə yanaşı Node.js (JavaScript) və g++ (C++) dillərində də duel və turnir keçirilməsi.\n\n### Plan\n- Monaco Editor dil seçici menyusu\n- Backend-də hər dil üçün ayrı izolyasiya və TLE limiti",
        "checklist": [
            ("Frontend dil seçici komponentinin dizaynı", False),
            ("Node.js və C++ sandbox icra modullarının yazılması", False),
            ("30 sual üçün JS və C++ starter_code şablonlarının hazırlanması", False),
        ],
    },
    {
        "title": "Turnir finalı üçün Canlı İzləyici Rejimi (Spectator Mode)",
        "list": "Backlog",
        "labels": ["Frontend", "Backend", "Turnir"],
        "cover": "yellow",
        "desc": "### Məqsəd\nTurnirdə mübarizəni dayandıran və ya kənardan izləyən iştirakçıların final duellərini canlı izləyə bilməsi.",
        "checklist": [
            ("Read-only Socket.io izləyici kanalının qurulması", False),
            ("Finalçıların kod yazma prosesinin canlı əks olunması", False),
        ],
    },
    {
        "title": "Admin Sual Yaratma və Test Etmə Paneli",
        "list": "Backlog",
        "labels": ["Frontend", "Supabase / DB", "UI / Dizayn"],
        "cover": "purple",
        "desc": "### Məqsəd\nSQL Editor istifadə etmədən birbaşa veb interfeysdən yeni Python sualı, görünən və gizli testlər əlavə etmək.",
        "checklist": [
            ("Admin rol yoxlaması (Supabase RLS)", False),
            ("Sual + JSON test generator forması", False),
            ("Bazaya yazmazdan əvvəl nümunə həllin avtomatik yoxlanması", False),
        ],
    },
    {
        "title": "Fərdi Məşq və Bot Dueli Rejimi (Solo Practice)",
        "list": "Backlog",
        "labels": ["Frontend", "Backend"],
        "cover": "green",
        "desc": "### Məqsəd\nRəqib gözləmədən vaxta qarşı və ya süni sürətli botlara qarşı məşq etmək imkanı.",
        "checklist": [
            ("Mövzu və çətinlik dərəcəsinə görə sual filtri", False),
            ("Simulyasiya olunmuş bot irəliləyiş taymeri", False),
        ],
    },
    {
        "title": "İstifadəçi Profili, Matç Tarixçəsi və Nailiyyət Nişanları",
        "list": "Backlog",
        "labels": ["Frontend", "Supabase / DB", "UI / Dizayn"],
        "cover": "pink",
        "desc": "### Məqsəd\nOyunçuların qələbə faizi, Elo qrafiki, keçmiş duelləri və ardıcıl qələbə (Streak) nişanlarını görməsi.",
        "checklist": [
            ("Profil səhifəsi və Elo dəyişimi qrafiki", False),
            ("Keçmiş duellərin tarixçəsi və həll vaxtları", False),
        ],
    },
    {
        "title": "Turnir Nəticələrinin PDF və CSV Formatında İxracı",
        "list": "Backlog",
        "labels": ["Frontend", "Turnir"],
        "cover": "sky",
        "desc": "### Məqsəd\n30 nəfərlik turnir bitdikdən sonra yekun liderlik cədvəlinin rəsmi protokol kimi yüklənməsi.",
        "checklist": [
            ("CSV cədvəl ixrac funksiyası", False),
            ("Qaliblər üçün PDF nəticə cədvəli şablonu", False),
        ],
    },

    # ==================== TO DO (3 kart) ====================
    {
        "title": "30 nəfərlik canlı sınaq turniri və Render oyanma protokolu",
        "list": "To Do",
        "labels": ["Turnir", "Backend", "DevOps"],
        "cover": "yellow",
        "desc": "### Yarışdan Əvvəlki Yoxlama\n- Yarış başlamazdan 5 dəqiqə əvvəl `codeclash.online` üzərindən sınaq kodu işlədərək Render 512MB RAM instansiyasını yuxudan oyatmaq\n- 15–30 paralel qoşulma ilə icra növbəsini test etmək",
        "checklist": [
            ("Render backend serverinin yarışdan 5 dəq əvvəl aktivləşdirilməsi", False),
            ("Çoxlu brauzer tabı / iştirakçı ilə paralel Submit yük testi", False),
            ("Socket.io gecikmə (latency) və RAM istifadəsinin monitorinqi", False),
        ],
    },
    {
        "title": "Yenilənmiş seed_30_questions.sql skriptinin Supabase-də icrası",
        "list": "To Do",
        "labels": ["Supabase / DB", "Təhlükəsizlik"],
        "cover": "purple",
        "desc": "### Məqsəd\nBaşlanğıc kodları (`starter_code`) təmizlənmiş 30 suallıq SQL skriptinin Supabase SQL Editor-da icra edilərək bazadakı köhnə sətirlərin yenilənməsi.",
        "checklist": [
            ("Dublikat sətirlərin təmizləndiyinin yoxlanması", False),
            ("ON CONFLICT yeniləmə sorğusunun Run edilməsi", False),
            ("questions cədvəlində 30 təmiz sualın təsdiqlənməsi", False),
        ],
    },
    {
        "title": "Turnir otağında səhifə yeniləndikdə (Refresh) Reconnect yoxlaması",
        "list": "To Do",
        "labels": ["Turnir", "Frontend", "Backend"],
        "cover": "orange",
        "desc": "### Məqsəd\nİştirakçının interneti qısa müddətlik kəsildikdə və ya səhifəni yenilədikdə turnir cədvəlindən düşmədən otağa qayıtması.",
        "checklist": [
            ("Sessiya və turnir ID-nin localStorage-də saxlanması", False),
            ("Socket reconnect zamanı aktiv sual və taymerin bərpası", False),
        ],
    },

    # ==================== IN PROGRESS (3 kart) ====================
    {
        "title": "Anti-Cheat: Bütün 30 sualın starter_code hissəsindən hazır həllərin silinməsi",
        "list": "In Progress",
        "labels": ["Təhlükəsizlik", "Backend", "Supabase / DB"],
        "cover": "red",
        "desc": "### Kritik Düzəliş\nBəzi sualların başlanğıc kodunda funksiyanın hazır həlli qaldığı üçün oyunçu kod yazmadan qalib ola bilirdi. Bütün 30 sual yalnız funksiya imzası və `pass` saxlanılmaqla təmizlənir.",
        "checklist": [
            ("questionBank.js içindəki 30 sualın audit olunması", True),
            ("seed_30_questions.sql içindəki starter_code sahələrinin təmizlənməsi", True),
            ("Canlı bazada bütün 30 sualın boş şablonla açıldığının yoxlanması", False),
        ],
    },
    {
        "title": "Anti-Cheat: Gizli testlərin (hidden_tests) giriş və cavablarının maskalanması",
        "list": "In Progress",
        "labels": ["Təhlükəsizlik", "Backend", "Frontend"],
        "cover": "red",
        "desc": "### Kritik Düzəliş\n`Submit` zamanı gizli testlərin `input` və `expected` dəyərlərinin terminala göndərilməsi dayandırılır. Frontend-də yalnız `🔒 Gizli test` və `✓ Keçdi / ✕ Xəta` nişanı göstərilir.",
        "checklist": [
            ("server.js-də duel məlumatlarından hidden_tests sahəsinin çıxarılması", True),
            ("codeExecutor.js-də gizli test nəticələrinin redact edilməsi", True),
            ("Arena.jsx terminalında kilidli gizli test görünüşünün yoxlanması", False),
        ],
    },
    {
        "title": "Boş çıxış ('' və ya None) ilə sualın keçilməsinin bloklanması",
        "list": "In Progress",
        "labels": ["Təhlükəsizlik", "Backend"],
        "cover": "red",
        "desc": "### Məqsəd\nİstifadəçi heç nə çap etmədikdə və ya funksiya `None` qaytardıqda testin avtomatik `passed: false` qaytarması və `totalTests > 0` şərtinin məcburi edilməsi.",
        "checklist": [
            ("Boş stdout və None nəticələrinin sərt rədd edilməsi", True),
            ("Bütün görünən + gizli testlər keçmədən xal verilməməsi", True),
        ],
    },

    # ==================== REVIEW (3 kart) ====================
    {
        "title": "Responsiv mobil arena dizaynı (< 768px Sual / Kod / Terminal tabları)",
        "list": "Review",
        "labels": ["Mobil UX", "Frontend", "UI / Dizayn"],
        "cover": "orange",
        "desc": "### Düzəliş\nTelefon ekranlarında sıxışmış 4 sətirlik redaktor və kəsilən terminal problemini həll edən 3-tablı (`📄 Sual`, `💻 Kod`, `🖥️ Terminal`) mobil interfeys.",
        "checklist": [
            ("h-screen overflow-hidden məhdudiyyətinin mobildə ləğvi", True),
            ("Sual, Kod və Terminal tab keçidlərinin qurulması", True),
            ("Yoxla/Təsdiqlə basıldıqda avtomatik Terminal tabına keçid", True),
        ],
    },
    {
        "title": "Ani yüklənən mobil kod redaktoru və Python simvol paneli",
        "list": "Review",
        "labels": ["Mobil UX", "Frontend"],
        "cover": "orange",
        "desc": "### Düzəliş\nMobil cihazlarda ağır Monaco CDN `Loading...` gecikməsinin ləğvi və klaviatura üstü `Tab`, `:`, `(`, `)`, `[`, `]`, `_`, `\"` düymə paneli.",
        "checklist": [
            ("Mobil üçün ani açılan sətir nömrəli Python redaktoru", True),
            ("Enter basıldıqda ':' sonrası avtomatik abzas (indent)", True),
            ("Klaviaturanın üstündə Python simvol köməkçi zolağı", True),
        ],
    },
    {
        "title": "Brendinq yeniləməsi: CodeClash tab başlığı və ⚔️ SVG favicon",
        "list": "Review",
        "labels": ["UI / Dizayn", "Frontend"],
        "cover": "pink",
        "desc": "### Düzəliş\n`frontend/index.html` faylındakı standart `frontend` yazısı və Vite ikonu `CodeClash — Rəqabətli Kod Dueli` və `⚔️` ikonu ilə əvəz edildi.",
        "checklist": [
            ("index.html <title> teqinin yenilənməsi", True),
            ("Inline SVG ⚔️ favicon əlavə edilməsi", True),
        ],
    },

    # ==================== TEST (3 kart) ====================
    {
        "title": "30 nəfərlik turnir üçün Async İcra Növbəsi (Max 3 Python prosesi)",
        "list": "Test",
        "labels": ["Turnir", "Backend", "DevOps"],
        "cover": "yellow",
        "desc": "### Məqsəd\nRender pulsuz planındakı **512 MB RAM** limitində 30 nəfər eyni anda kod göndərdikdə serverin çökməməsi üçün növbə (Queue) sistemi.",
        "checklist": [
            ("Eyni anda maksimum 3 paralel Python prosesi limiti", True),
            ("Növbədə gözləyən sorğuların ardıcıl və itkisiz icrası", True),
            ("Turnir rejiminin 30 suallıq baza ilə inteqrasiya testi", True),
        ],
    },
    {
        "title": "Ekran altı mobil ▶ Yoxla və ✓ Təsdiqlə düymələrinin cihaz testi",
        "list": "Test",
        "labels": ["Mobil UX", "Frontend"],
        "cover": "orange",
        "desc": "### Məqsəd\nTelefonda mövcud olmayan `(Ctrl+Enter)` ipucunun gizlədilməsi və baş barmaqla rahat basılan sabit alt panel düymələrinin Poco M6 Pro / mobil brauzerdə yoxlanması.",
        "checklist": [
            ("Ctrl+Enter mətninin mobil ekranlarda gizlədilməsi", True),
            ("Sabit alt paneldə Yoxla və Təsdiqlə düymələrinin yerləşdirilməsi", True),
            ("Real smartfon ekranında toxunuş və klaviatura testi", False),
        ],
    },
    {
        "title": "Turnir liderlik cədvəli və Socket.io paket optimallaşdırılması",
        "list": "Test",
        "labels": ["Turnir", "Backend"],
        "cover": "green",
        "desc": "### Məqsəd\n30 qoşulmuş istifadəçiyə yalnız yüngül xal və irəliləyiş yeniləmələrinin göndərilməsi.",
        "checklist": [
            ("Yüngül JSON state yayımı (broadcast)", True),
            ("Canlı liderlik cədvəli sıralama dəqiqliyinin testi", True),
        ],
    },

    # ==================== DONE (9 kart) ====================
    {
        "title": "Layihə arxitekturası, GitHub CI/CD və codeclash.online deploy",
        "list": "Done",
        "labels": ["DevOps", "Frontend", "Backend"],
        "cover": "sky",
        "desc": "### Tamamlandı\nReact/Vite frontend (Vercel), Node/Python backend (Render) və GitHub (`bagir10/CodeClash`) avtomatik deploy axını quruldu.",
        "checklist": [
            ("Frontend və Backend mühit dəyişənlərinin (ENV) qurulması", True),
            ("Vercel üzərində codeclash.online domeninin aktivləşdirilməsi", True),
            ("Render backend servisinin və CORS siyasətinin sazlanması", True),
        ],
    },
    {
        "title": "Supabase PostgreSQL baza sxemi və Elo reytinq sistemi (+25 / -18)",
        "list": "Done",
        "labels": ["Supabase / DB", "Backend"],
        "cover": "purple",
        "desc": "### Tamamlandı\n`users`, `questions`, `matches`, `submissions` cədvəlləri və duel nəticəsinə görə avtomatik Elo yenilənməsi.",
        "checklist": [
            ("PostgreSQL cədvəlləri və əlaqələrinin yaradılması", True),
            ("Qələbə (+25) və məğlubiyyət (-18) Elo alqoritmi", True),
            ("Canlı liderlik cədvəli sorğularının optimallaşdırılması", True),
        ],
    },
    {
        "title": "Google OAuth giriş axını və #access_token sessiya təmizlənməsi",
        "list": "Done",
        "labels": ["Frontend", "Təhlükəsizlik"],
        "cover": "blue",
        "desc": "### Tamamlandı\nGoogle girişindən sonra yaranan `401 (Unauthorized)` xətası həll edildi, token avtomatik oxunub URL təmizlənir.",
        "checklist": [
            ("OAuth callback zamanı #access_token avtomatik emalı", True),
            ("URL hash təmizlənməsi və birbaşa Lobby keçidi", True),
            ("401 Unauthorized sorğu xətasının aradan qaldırılması", True),
        ],
    },
    {
        "title": "30 kateqoriyalı Python sual bankı (5 mövzu, görünən və gizli testlər)",
        "list": "Done",
        "labels": ["Supabase / DB", "Backend"],
        "cover": "purple",
        "desc": "### Tamamlandı\nMassivlər, Mətnlər, Riyaziyyat, Məntiq və Alqoritmlər üzrə Easy/Medium/Hard səviyyəli 30 məsələ bazaya əlavə edildi.",
        "checklist": [
            ("30 unikal alqoritmik məsələnin tərtibi", True),
            ("Hər sual üçün 2 görünən + 3+ gizli test dəstinin yazılması", True),
            ("Supabase SQL Editor ilə bazaya yüklənməsi", True),
        ],
    },
    {
        "title": "Anti-Repeat Matchmaking (Son 25 sual tarixçəsi yoxlaması)",
        "list": "Done",
        "labels": ["Backend", "Supabase / DB"],
        "cover": "green",
        "desc": "### Tamamlandı\nOyunçuların ardıcıl duellərdə eyni suallarla qarşılaşmaması üçün son 25 həll edilmiş sual tarixçəsi nəzərə alınır.",
        "checklist": [
            ("Oyunçuların son 25 sual ID-sinin bazadan yoxlanması", True),
            ("Təkrarlanmayan təsadüfi sual hovuzu seçimi", True),
        ],
    },
    {
        "title": "VS Code səviyyəsində Monaco Code Editor və klaviatura qısayolları",
        "list": "Done",
        "labels": ["Frontend", "UI / Dizayn"],
        "cover": "blue",
        "desc": "### Tamamlandı\n`@monaco-editor/react` ilə `vs-dark` tema, avtomatik abzas, `Ctrl+Enter` (Yoxla) və `Ctrl+Shift+Enter` (Təsdiqlə) qısayolları.",
        "checklist": [
            ("Monaco Editor vs-dark və Python sintaksis konfiqurasiyası", True),
            ("Ctrl+Enter və Ctrl+Shift+Enter hotkey dəstəyi", True),
            ("Kodu Sıfırla düyməsinin əlavə edilməsi", True),
        ],
    },
    {
        "title": "2-tablı interaktiv terminal (Test Nümunələri və Konsol / Xətalar)",
        "list": "Done",
        "labels": ["Frontend", "UI / Dizayn"],
        "cover": "blue",
        "desc": "### Tamamlandı\nTest nəticələrini (`Input`, `Expected`, `Actual`, `ms`) və Python `traceback` çıxışlarını ayıran ikili terminal paneli.",
        "checklist": [
            ("Test Nümunələri tabı və Yaşıl/Qırmızı status nişanları", True),
            ("Konsol / Xətalar tabı və təmiz stderr/stdout göstəricisi", True),
        ],
    },
    {
        "title": "Python AST təhlükəsizlik sandbox-u, 3s TLE və 3-qatlı cavab yoxlayıcısı",
        "list": "Done",
        "labels": ["Təhlükəsizlik", "Backend"],
        "cover": "red",
        "desc": "### Tamamlandı\nTəhlükəli modulların (`os`, `sys`, `subprocess` və s.) AST bloklanması, 3000ms TLE limiti və `safe_literal` + `1e-6` float tolerantlıqlı cavab müqayisəsi.",
        "checklist": [
            ("AST modul və eval/exec təhlükəsizlik filtri", True),
            ("3 saniyəlik TLE proses dayandırma mexanizmi", True),
            ("safe_literal, whitespace və dırnaq normalizasiyası", True),
        ],
    },
    {
        "title": "Canlı 1v1 duel axını (Blitz / Klassik) və Web Audio API səs effektləri",
        "list": "Done",
        "labels": ["Frontend", "Backend", "UI / Dizayn"],
        "cover": "green",
        "desc": "### Tamamlandı\nBlitz (3 sual / 15 dəq) və Klassik (5 sual / 25 dəq) rejimləri, rəqibin canlı irəliləyişi və brauzer Web Audio API səs effektləri.",
        "checklist": [
            ("Blitz və Klassik oyun rejimi seçimi", True),
            ("Canlı rəqib irəliləyiş sayğacı və oyun sonu kod analizi", True),
            ("Web Audio API səs effektləri və Mute düyməsi", True),
        ],
    },
]

for idx, c in enumerate(cards, start=1):
    card_obj = req(
        "POST",
        "/cards",
        name=c["title"],
        desc=c["desc"],
        idList=lists[c["list"]],
        idLabels=",".join(labels[l] for l in c["labels"]),
        pos="bottom",
    )
    if c.get("cover"):
        try:
            req(
                "PUT",
                f"/cards/{card_obj['id']}",
                json_body={"cover": {"color": c["cover"], "size": "normal", "brightness": "dark"}},
            )
        except Exception:
            pass

    chk = req("POST", "/checklists", idCard=card_obj["id"], name="Tapşırıq Mərhələləri")
    for item_text, is_done in c["checklist"]:
        req(
            "POST",
            f"/checklists/{chk['id']}/checkItems",
            name=item_text,
            checked="true" if is_done else "false",
        )
    print(f"  ✓ [{idx}/27] {c['list']} → {c['title']}")

print("\nHazırdır! Bütün 6 mərhələ, rəngli örtüklər və 27 detallı kart CodeClash lövhəsinə yükləndi.")