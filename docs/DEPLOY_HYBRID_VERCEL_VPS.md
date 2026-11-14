# Panduan CI/CD & Deploy Kanarau: Frontend Vercel + Backend VPS Ubuntu (Nginx + SSL)

Arsitektur ini memisahkan beban kerja secara cerdas dan efisien:
- **Frontend (Web):** Dihosting di **Vercel** pada subdomain `https://kanarau.pdfumi.com` (100% Gratis Selamanya).
- **Backend (API):** Berjalan di **VPS Ubuntu 43.134.26.73** pada subdomain `https://api-kanarau.pdfumi.com` via Docker Compose (Port host 8085).
- **Database (PostgreSQL):** Dibuat dan dijalankan **100% otomatis** oleh Docker Compose (Volume `kanarau_pg`).
- **Reverse Proxy & SSL:** Dikelola oleh **Host Nginx** & **Certbot Let's Encrypt** langsung di VPS.

Dengan konfigurasi ini:
- **Tidak perlu beli domain baru.** Memanfaatkan domain `pdfumi.com` yang sudah Anda miliki.
- **Sertifikat SSL Resmi:** Terpasang langsung via Let's Encrypt / Certbot (`api-kanarau.pdfumi.com`).
- **Zero-touch CI/CD:** Setiap kali Anda melakukan `git push origin main`, frontend otomatis ter-deploy ke Vercel dan backend otomatis ter-deploy ke VPS.

---

## Bagian 1: Setup Frontend di Vercel (Sekali Setup)

1. Buka [vercel.com](https://vercel.com) dan login menggunakan akun GitHub Anda.
2. Klik tombol **Add New...** -> **Project**.
3. Pilih repository GitHub **`kanarau`**.
4. Pada bagian **Root Directory**, klik **Edit** lalu pilih folder: `web`.
5. Framework Preset akan otomatis terdeteksi sebagai **Vite**.
6. Buka bagian **Environment Variables**, tambahkan 1 variabel:
   - **Key:** `VITE_API_BASE`
   - **Value:** `https://api-kanarau.pdfumi.com`
7. Klik **Deploy**.

### Pasang Subdomain di Vercel:
Setelah deploy selesai:
1. Buka project Kanarau di Vercel -> Tab **Settings** -> **Domains**.
2. Masukkan domain: `kanarau.pdfumi.com` -> Klik **Add**.
3. Vercel akan memberikan petunjuk CNAME (biasanya `45b17a9a95780257.vercel-dns-017.com` atau `cname.vercel-dns.com`).

---

## Bagian 2: Setup Secrets di GitHub Repository `kanarau`

Buka browser: **GitHub Repo Kanarau** -> Tab **Settings** -> **Secrets and variables** -> **Actions** -> Klik **New repository secret**.

Tambahkan secret berikut:

| Nama Secret | Nilai yang Dimasukkan |
|---|---|
| `VPS_HOST` | `43.134.26.73` |
| `VPS_USER` | `ubuntu` |
| `VPS_SSH_KEY` | Salin seluruh isi file private key SSH Anda |
| `VPS_PORT` | `22` |
| `KANARAU_PROD_ENV` | Salin seluruh isi konfigurasi environment di bawah ini: |

Contoh isi secret `KANARAU_PROD_ENV`:
```env
# Port aplikasi backend
SERVER_PORT=8085

# Password Database PostgreSQL
DB_PASSWORD=GantiPasswordKuatKanarau123!

# JWT Secret untuk autentikasi login (minimal 32 karakter acak)
JWT_SECRET=rahasia-jwt-kanarau-production-minimal-256-bit-key-harus-panjang-dan-acak-12345
JWT_EXPIRATION_MS=86400000

# CORS Origins (domain frontend Vercel dan custom subdomain Anda)
KANARAU_CORS_ORIGINS=https://kanarau.pdfumi.com,https://kanarau.vercel.app,https://*.vercel.app
```

---

## Bagian 3: Konfigurasi Subdomain API di Nginx + SSL Host VPS

Aplikasi backend berjalan di container Docker pada port **8085**. Host Nginx menangani routing domain publik dan SSL HTTPS:

1. Buat file konfigurasi Nginx untuk subdomain `api-kanarau.pdfumi.com`:
   ```bash
   sudo nano /etc/nginx/sites-available/api-kanarau.pdfumi.com
   ```

2. Isi dengan konfigurasi reverse proxy:
   ```nginx
   server {
       listen 80;
       listen [::]:80;
       server_name api-kanarau.pdfumi.com;

       location / {
           proxy_pass http://127.0.0.1:8085;
           proxy_set_header Host $host;
           proxy_set_header X-Real-IP $remote_addr;
           proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
           proxy_set_header X-Forwarded-Proto $scheme;

           proxy_read_timeout 120s;
           proxy_send_timeout 120s;
       }
   }
   ```

3. Aktifkan konfigurasi (symlink) dan uji sintaks:
   ```bash
   sudo ln -sfn /etc/nginx/sites-available/api-kanarau.pdfumi.com /etc/nginx/sites-enabled/
   sudo nginx -t
   sudo systemctl reload nginx
   ```

4. Pasang SSL otomatis menggunakan Certbot:
   ```bash
   sudo certbot --nginx -d api-kanarau.pdfumi.com --non-interactive --agree-tos -m admin@pdfumi.com --redirect
   ```

---

## Bagian 4: Pengaturan DNS di Cloudflare

Buka dashboard DNS Cloudflare untuk domain `pdfumi.com`, pastikan record berikut ada:

1. **Frontend Kanarau (Vercel):**
   - **Type:** `CNAME`
   - **Name:** `kanarau`
   - **Target:** `45b17a9a95780257.vercel-dns-017.com`
   - **Proxy:** DNS only (Awan Abu-abu)

2. **Backend API Kanarau (VPS Ubuntu):**
   - **Type:** `A`
   - **Name:** `api-kanarau`
   - **IPv4 address:** `43.134.26.73`
   - **Proxy:** DNS only (Awan Abu-abu)

---

## Cara Melakukan Deploy Manual / Update

Jika melakukan deploy manual langsung di VPS:

```bash
cd /var/www/kanarau
git pull origin main
docker compose -f docker-compose.prod.yml up -d --build
```

- **Frontend:** Otomatis di-build dan di-publish oleh **Vercel** ke `https://kanarau.pdfumi.com`.
- **Backend & Database:** Otomatis berjalan di **VPS Ubuntu** di `https://api-kanarau.pdfumi.com`.
