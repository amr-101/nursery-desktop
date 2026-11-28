# إدارة الحضانة — برنامج ويندوز (Electron + GitHub Actions)

- `index.html` = السيستم نفسه (ملف واحد، يشتغل أوفلاين بالكامل)
- `main.js` = نافذة البرنامج
- `package.json` = إعدادات البناء
- `.github/workflows/build.yml` = بيبني ملف التنصيب `.exe` على GitHub تلقائيًا

## الخطوات

1. اعمل Repository جديد على GitHub (Private لو عايزه خاص).
2. ارفع **كل** محتويات المجلد مع الحفاظ على فولدر `.github` (لازم يظهر `.github/workflows/build.yml`).
3. تبويب **Actions** > **Build Windows Installer** > **Run workflow**.
4. بعد 3-5 دقايق نزّل **windows-installer** من Artifacts (zip فيه ملف `Nursery Manager-Setup-1.0.0.exe`).
5. لنسخة رسمية في Releases: اعمل Tag بالشكل `v1.0.0` والـ exe هيتضاف لوحده.
6. شغّل الـ exe على ويندوز وثبّته.

## تحديث النسخة
بدّل `index.html`، غيّر `version` في `package.json`، وكرر الخطوة 3 أو 5.
البيانات محفوظة داخل البرنامج على جهاز العميل ولا تتمسح بالتحديث.

## أيقونة
حط ملف `build/icon.ico` (256×256) وهيتاخد تلقائيًا.
