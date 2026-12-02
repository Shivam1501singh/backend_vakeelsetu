# Frontend Integration Guide & API Reference

> [!IMPORTANT]
> **Admin Panel & RBAC Architecture Updates (Breaking Changes)**:
> - All back-office routes live exclusively under `/api/admin/*` with unified authentication via `POST /api/admin/login` (see **Section 25**).
> - RBAC roles are strictly isolated to Admin Panel staff (`ContentCreator`) accounts with inline role assignment on creation (see **Section 26**).
> - Admin advocate profile editing (`PATCH /api/admin/advocates/:id/profile`) and rejected profiles queue (`GET /api/admin/advocates/rejected`) are documented in **Section 27**.

This document serves as a complete integration guide for frontend developers to connect their React/Vite (or any frontend client) application to the backend authentication services. 

It covers both the **User** and the upgraded **Advocate** registration and login flows, including API specifications, validation requirements, and frontend integration code snippets.

---

## 1. Tech Stack & Connection Defaults
- **Backend Base URL:** `http://localhost:5000`
- **Prefix:** `/api` (All routes are prefixed, e.g. `http://localhost:5000/api/auth/me`)
- **Session Mechanism:** JSON Web Tokens (JWT) signed and set as an HTTP-only secure cookie named `auth_token` (Web) OR via `Authorization: Bearer <token>` header (Mobile / App Clients).
- **Axios Configuration requirement (Web):** You **MUST** configure your Axios client or Fetch wrapper to send credentials (`withCredentials: true`). Otherwise, the session cookie will not be stored or sent back.
- **Header Configuration (Mobile/App):** You can retrieve the `token` directly from the JSON body of login responses and pass it in subsequent authenticated requests using the header `Authorization: Bearer <your_token>`.

### Client Configuration Example (Web with Cookies)
```javascript
import axios from 'axios';

const api = axios.create({
  baseURL: 'http://localhost:5000/api',
  withCredentials: true // MANDATORY for HTTP-only cookie synchronization on Web
});

export default api;
```

### Client Configuration Example (Mobile / Bearer Token)
```javascript
import axios from 'axios';

const api = axios.create({
  baseURL: 'http://localhost:5000/api'
});

// Attach bearer token if stored in mobile storage
api.interceptors.request.use((config) => {
  const token = getSavedToken(); // Fetch token from secure storage (SecureStore, Keychain, etc.)
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export default api;
```

---

## 2. Core Authentication Matrix

| Account Type | Authentication Mode | ID Field | Credentials Required |
| :--- | :--- | :--- | :--- |
| **User** | Phone OTP | `phone` | 6-digit SMS code |
| **User** | Email OTP | `email` | 6-digit Email code |
| **User** | Google OAuth | Google ID | None (Google verified callback) |
| **Advocate** | Phone OTP | `phone` | 6-digit SMS code |
| **Advocate** | Email OTP | `email` | 6-digit Email code |
| **Advocate** | Google OAuth | Google ID | None (Google verified callback) |

*Note: Advocate registrations require password hashing on creation, but logins currently verify via passwordless OTP or Google OAuth channels.*

---

## 3. User Registration Flow
The User registration is a 3-step wizard.

```text
Step 1: Name + Email Start ──> Email OTP / Google ──> Step 2: Phone Verification (Send & Verify OTP) ──> Step 3: Address & Profile Complete (Finalizes Auto-Creation)
```

### Endpoints Reference

#### Step 1 (Part A): Start & Send Email OTP
- **Endpoint:** `POST /api/auth/user/register/start`
- **Request Body:**
  ```json
  { 
    "fullName": "Shivam Singh", 
    "email": "user@example.com",
    "registrationId": "uuid-string" (optional: pass to update/resubmit details)
  }
  ```
- **Response:**
  ```json
  { 
    "success": true, 
    "message": "Verification OTP sent to your email.",
    "registrationId": "uuid-string",
    "email": "user@example.com"
  }
  ```

#### Step 1 (Part B): Resend Email OTP
- **Endpoint:** `POST /api/auth/user/register/resend-email-otp`
- **Request Body:**
  ```json
  { "registrationId": "uuid-string", "email": "user@example.com" }
  ```
- **Response:**
  ```json
  { "success": true, "message": "OTP sent to your email address successfully." }
  ```

#### Step 1 (Part C): Verify Email OTP
- **Endpoint:** `POST /api/auth/user/verify-email`
- **Request Body:**
  ```json
  { "registrationId": "uuid-string", "otp": "123456" }
  ```
- **Response:**
  ```json
  { 
    "success": true, 
    "message": "Email verified successfully.", 
    "registrationId": "uuid-string",
    "registration": {
      "fullName": "Shivam Singh",
      "email": "user@example.com",
      "emailVerified": true
    },
    "nextStep": 2
  }
  ```

#### Step 1 (Alternative): "Continue with Google / Gmail" Auth Link
Instead of manually typing an email and waiting for an OTP, users can tap **"Continue with Google"** / **"Continue with Gmail"**.

- **Mobile App Link:**
  ```text
  GET http://localhost:5000/api/auth/user/google/register
  ```
  *(Optional: pass `?registrationId=<uuid>` if name was already entered)*
  - **Redirect Received in Mobile App:**
    `advocateconnect://register-callback?step=2&registrationId=<session_id>&type=user&fullName=<name>&email=<email>`
  - The mobile app automatically extracts `registrationId` and advances the UI directly to **Step 2 (Phone Verification)** with email already verified.

- **Web Browser Link:**
  ```text
  GET http://localhost:5000/api/auth/user/google/register?platform=web
  ```
  - **Redirect Received in Web Client:**
    `http://localhost:5173/register/user?step=2&registrationId=<session_id>`

#### Query Registration Session Details (Helpful for Google OAuth Callback resume)
- **Endpoint:** `GET /api/auth/user/register/session/:registrationId`
- **Response:**
  ```json
  {
    "success": true,
    "session": {
      "id": "uuid-string",
      "fullName": "Shivam Singh",
      "email": "user@example.com",
      "emailVerified": true,
      "phone": "9876543210",
      "phoneVerified": true,
      "accountType": "USER"
    }
  }
  ```

#### Step 2 (Part A): Send Phone OTP
- **Endpoint:** `POST /api/auth/user/send-phone-otp`
- **Request Body:**
  ```json
  {
    "registrationId": "uuid-string",
    "phone": "9876543210"
  }
  ```
- **Response:**
  ```json
  { "success": true, "message": "OTP sent successfully" }
  ```

#### Step 2 (Part B): Verify Phone OTP
- **Endpoint:** `POST /api/auth/user/verify-phone`
- **Request Body:**
  ```json
  {
    "registrationId": "uuid-string",
    "otp": "123456"
  }
  ```
- **Response:**
  ```json
  {
    "success": true,
    "message": "Phone number verified successfully",
    "phoneVerified": true
  }
  ```

#### Step 3: Complete Profile Details (Address & Location Step)
- **Endpoint:** `POST /api/auth/user/profile`
- **Security Check:** `emailVerified === true` and `phoneVerified === true` must be true in the registration session. If not, the request will be rejected.
- **Request Body:**
  ```json
  {
    "registrationId": "uuid-string",
    "city": "Ghaziabad",
    "state": "Uttar Pradesh",
    "pincode": "201014",
    "latitude": 28.6692,
    "longitude": 77.4538
  }
  ```
- **Location Fields (Optional):**
  - `latitude` — `number` (or float representation), representing the latitude coordinate of user's browser location (fetched via `navigator.geolocation.getCurrentPosition()`).
  - `longitude` — `number` (or float representation), representing the longitude coordinate of user's browser location.
- **Response (Auto-creates User account and clears session):**
  ```json
  {
    "success": true,
    "message": "Profile completed successfully."
  }
  ```
- **Error Response (If phone is not verified yet):**
  ```json
  {
    "success": false,
    "message": "Please verify your phone number before adding your address."
  }
  ```

---

## 4. Advocate Registration Flow (Simplified Wizard)

```text
Step 1: Name + Email (Email OTP / Google)
        ↓
Step 2: Upload Photo & Gender Selection
        ↓
Step 3: Phone OTP Verification (Powerstext SMS)
        ↓
Step 4: Professional Info (Bar Council ID, Aadhaar, Languages)
        ↓
Step 5: Password Security Configuration
        ↓
Step 6: Location Selectors (Country, State, City)
        ↓
Step 7: Review & Finalize Account Creation
```

### Endpoints Reference & Payloads

#### Step 1 (Part A): Start & Send Email OTP
- **Endpoint:** `POST /api/auth/advocate/register/start`
- **Request Body:**
  ```json
  { 
    "fullName": "Shivam Singh", 
    "email": "advocate@example.com",
    "registrationId": "uuid-string" (optional: pass to update/resubmit details)
  }
  ```
- **Response:**
  ```json
  { 
    "success": true, 
    "message": "Verification OTP sent to your email.",
    "registrationId": "uuid-string",
    "email": "advocate@example.com"
  }
  ```

#### Step 1 (Part B): Resend Email OTP
- **Endpoint:** `POST /api/auth/advocate/register/resend-email-otp`
- **Request Body:**
  ```json
  { "registrationId": "uuid-string", "email": "advocate@example.com" }
  ```
- **Response:**
  ```json
  { "success": true, "message": "OTP sent to your email address successfully." }
  ```

#### Step 1 (Part C): Verify Email OTP
- **Endpoint:** `POST /api/auth/advocate/verify-email`
- **Request Body:**
  ```json
  { "registrationId": "uuid-string", "otp": "123456" }
  ```
- **Response:**
  ```json
  { 
    "success": true, 
    "message": "Email verified successfully.", 
    "registrationId": "uuid-string",
    "registration": {
      "fullName": "Shivam Singh",
      "email": "advocate@example.com",
      "emailVerified": true
    },
    "nextStep": 2
  }
  ```

#### Step 1 (Alternative): "Continue with Google / Gmail" Auth Link
Advocates can also tap **"Continue with Google"** / **"Continue with Gmail"** during registration.

- **Mobile App Link:**
  ```text
  GET http://localhost:5000/api/auth/advocate/google/register
  ```
  *(Optional: pass `?registrationId=<uuid>` if name was already entered)*
  - **Redirect Received in Mobile App:**
    `advocateconnect://register-callback?step=2&registrationId=<session_id>&type=advocate&fullName=<name>&email=<email>`
  - The mobile app extracts `registrationId` and advances the UI directly to **Step 2 (Photo & Gender Selection)** with email pre-verified.

- **Web Browser Link:**
  ```text
  GET http://localhost:5000/api/auth/advocate/google/register?platform=web
  ```
  - **Redirect Received in Web Client:**
    `http://localhost:5173/register/advocate?step=2&registrationId=<session_id>`

#### Query Registration Session Details (Helpful for Google OAuth Callback resume)
- **Endpoint:** `GET /api/auth/advocate/register/session/:registrationId`
- **Response:**
  ```json
  {
    "success": true,
    "session": {
      "id": "uuid-string",
      "fullName": "Shivam Singh",
      "email": "advocate@example.com",
      "emailVerified": true,
      "phone": "9876543210",
      "phoneVerified": false,
      "profilePhotoUrl": "...",
      "profilePhotoPublicId": "...",
      "gender": "Male",
      "accountType": "ADVOCATE"
    }
  }
  ```

#### Step 2 (Part A): Upload Profile Photo
- **Endpoint:** `POST /api/auth/advocate/upload-profile-photo`
- **Content-Type:** `multipart/form-data`
- **Body Form-Data:**
  - `profilePhoto`: File (Supports JPG, JPEG, PNG, WEBP. Max size: 5MB)
- **Response:**
  ```json
  {
    "success": true,
    "profilePhotoUrl": "https://res.cloudinary.com/.../advocates/xxxx.png",
    "profilePhotoPublicId": "advocates/xxxx"
  }
  ```

#### Step 2 (Part B): Submit Basic Details
- **Endpoint:** `POST /api/auth/advocate/register/start`
- **Request Body:**
  ```json
  {
    "fullName": "Shivam Singh",
    "email": "advocate@example.com",
    "profilePhotoUrl": "https://res.cloudinary.com/.../advocates/xxxx.png",
    "profilePhotoPublicId": "advocates/xxxx",
    "gender": "Male",
    "registrationId": "uuid-string"
  }
  ```
- **Response:**
  ```json
  {
    "success": true,
    "registrationId": "uuid-string"
  }
  ```

#### Step 3: Send & Verify Phone OTP
- **Send OTP:** `POST /api/auth/advocate/send-phone-otp`
  - Body: `{ "registrationId": "uuid-string", "phone": "9876543210" }`
- **Verify OTP:** `POST /api/auth/advocate/verify-phone`
  - Body: `{ "registrationId": "uuid-string", "otp": "123456" }`

#### Step 4: Address & Office Details (Multipart Form)
- **Endpoint:** `POST /api/auth/advocate/profile`
- **Authentication:** `registrationId` from session (not logged in yet)
- **Content-Type:** `multipart/form-data`

> [!IMPORTANT]
> The advocate's office is collected **once at registration** during this step. Exactly **one office** per advocate is supported.

- **Request Fields (`multipart/form-data`):**

  | Field | Type | Required | Description / Rules |
  |---|---|---|---|
  | `registrationId` | Text | Yes | Active session ID from Step 1. |
  | `officeAddress` | Text | Yes | Physical office / chamber address (min 10, max 255 chars). |
  | `pincode` | Text | Yes | Exactly 6 digits (`^[0-9]{6}$`). |
  | `city` | Text | Yes | Min 2, max 100 chars (e.g. `"New Delhi"`). |
  | `state` | Text | Yes | Valid Indian State or UT name (max 100 chars). |
  | `officeLatitude` | Text / Number | Yes | Decimal coordinate (-90 to 90). |
  | `officeLongitude` | Text / Number | Yes | Decimal coordinate (-180 to 180). |
  | `officePhoto` | File | Yes* | Office photo (JPEG, PNG, WEBP, max 5MB). *Required on first save; optional on re-saves if photo was already uploaded. |

- **Postman Configuration:**
  - Method: `POST`
  - URL: `{{BACKEND_URL}}/api/auth/advocate/profile`
  - Body: Select **form-data**
    - `registrationId` (Text): `{{registration_id}}`
    - `officeAddress` (Text): `Chamber 402, Lawyers Chambers Block, Supreme Court of India`
    - `pincode` (Text): `110001`
    - `city` (Text): `New Delhi`
    - `state` (Text): `Delhi`
    - `officeLatitude` (Text): `28.6219`
    - `officeLongitude` (Text): `77.2393`
    - `officePhoto` (File): *Select image file (`.jpg`/`.png`/`.webp` ≤ 5MB)*

- **Success Response (`200 OK`):**
  ```json
  {
    "success": true,
    "message": "Office and address details saved.",
    "registrationId": "f7a3b4c2-9e8d-4f1a-b3c5-7d8e9f0a1b2c",
    "officePhotoUrl": "https://res.cloudinary.com/vakeelsetu/image/upload/v1730000000/advocates/office_abc123.jpg"
  }
  ```

---

#### Step 5: Complete Advocate Registration
- **Endpoint:** `POST /api/auth/advocate/register/complete` (or `POST /api/auth/advocate/profile` with `application/json`)
- **Authentication:** `registrationId` from session
- **Content-Type:** `application/json`

- **Request Body:**
  ```json
  {
    "registrationId": "f7a3b4c2-9e8d-4f1a-b3c5-7d8e9f0a1b2c",
    "barCouncilId": "D/1234/2024",
    "aadhaarNumber": "987654321098",
    "password": "SecurePassword123",
    "languagesSpoken": ["Hindi", "English"],
    "state": "Delhi",
    "city": "New Delhi",
    "pincode": "110001"
  }
  ```

> [!WARNING]
> If Step 4 was skipped or office fields were not filled, registration completion fails with `400 Bad Request`:
> ```json
> {
>   "success": false,
>   "message": "Office address, office photo, and office coordinates are required before completing registration.",
>   "missingFields": ["officeAddress", "officePhoto", "officeLocation"]
> }
> ```

- **Registration Completion Side-Effects:**
  - Office fields (`officeAddress`, `officePhotoUrl`, `officePhotoPublicId`, `officeLatitude`, `officeLongitude`, `officeLocationUpdatedAt`) are copied from session to the new `Advocate` record.
  - Registration coordinates `latitude` and `longitude` are automatically set to `officeLatitude` and `officeLongitude`.
  - Cloudinary public IDs are strictly protected and never leaked in API responses.

- **Success Response (`200 OK`):**
  ```json
  {
    "success": true,
    "message": "Registration completed successfully.",
    "advocateId": "c1f7b024-4f9e-4b42-8924-1b1574a23b32"
  }
  ```

- **Postman Testing (Address & Office Step):**

  | Test | Condition | Expected Result |
  |---|---|---|
  | Valid Submission | All fields present, valid coordinates, valid image | `200 OK` with `officePhotoUrl` |
  | Missing Photo First Time | No file attached and session has no photo | `400 Bad Request` — Office photo is required. |
  | Address Too Short | `officeAddress` < 10 characters | `400 Bad Request` — Office address must be at least 10 characters. |
  | Latitude Out of Range | `officeLatitude: 91` | `400 Bad Request` — officeLatitude must be between -90 and 90. |
  | Missing One Coordinate | `officeLatitude` sent without `officeLongitude` | `400 Bad Request` — officeLongitude is required. |
  | Invalid Pincode | `pincode: "1100"` | `400 Bad Request` — Pincode must be exactly 6 digits. |
  | Session Resume | `GET /api/auth/advocate/register/session/:id` | Returns session with office fields; `officePhotoPublicId` omitted |

## 5. Google OAuth — Web and Mobile

### Overview & Architecture
The backend provides a unified Google OAuth implementation supporting both the **Web Application** (Single Page App / Next.js / Vite) and the **React Native Mobile Application** (`WebBrowser.openAuthSessionAsync()`).

```text
                                  GOOGLE OAUTH INITIATION
                        ┌────────────────────────────────────────┐
                        │   GET /api/auth/google?client=web      │
                        │   GET /api/auth/google?client=mobile   │
                        └───────────────────┬────────────────────┘
                                            │
                                  Validate Client Param
                                ('web' | 'mobile' allowed)
                                            │
                                Encode Secure OAuth State
                             { client, registrationId, ... }
                                            │
                                            ▼
                                  Google Authentication
                                            │
                                            ▼
                                  Backend OAuth Callback
                                            │
                               Validate State & Identify Client
                                            │
                             ┌──────────────┴──────────────┐
                             │                             │
                      client === 'web'              client === 'mobile'
                             │                             │
                             ▼                             ▼
                      WEB_CLIENT_URL               MOBILE_CLIENT_URL
                 (http://localhost:5173)         (advocateconnect://)
                             │                             │
               • Set HTTP-only auth_token cookie • Redirect with 60s exchange code
               • Redirect to /dashboard          • Client exchanges code for JWT
```

---

### Environment Variables

Configure distinct client URLs in `.env` for both local development and production deployments:

```env
# Web Client Configuration
WEB_CLIENT_URL="http://localhost:5173"
CLIENT_URL="http://localhost:5173" # Backward-compatible fallback

# Mobile Client Configuration
MOBILE_CLIENT_URL="advocateconnect://"
MOBILE_APP_SCHEME="advocateconnect"

# Google OAuth Credentials & Backend Callbacks
GOOGLE_CLIENT_ID="your-google-client-id.apps.googleusercontent.com"
GOOGLE_CLIENT_SECRET="your-google-client-secret"
GOOGLE_USER_LOGIN_CALLBACK_URL="https://your-backend-domain.com/api/auth/user/google/login/callback"
GOOGLE_USER_REGISTER_CALLBACK_URL="https://your-backend-domain.com/api/auth/user/google/register/callback"
GOOGLE_ADVOCATE_LOGIN_CALLBACK_URL="https://your-backend-domain.com/api/auth/advocate/google/login/callback"
GOOGLE_ADVOCATE_REGISTER_CALLBACK_URL="https://your-backend-domain.com/api/auth/advocate/google/register/callback"
```

#### Production Configuration Example
```env
WEB_CLIENT_URL="https://lawyer-web-app.com"
MOBILE_CLIENT_URL="advocateconnect://"
```

---

### OAuth Initiation Endpoints

Initiate OAuth by providing `client=web` or `client=mobile`. If the parameter is omitted, it safely defaults to `web` for backward compatibility.

| Flow | Role | Method & Endpoint | Query Params | Description |
| :--- | :--- | :--- | :--- | :--- |
| **Generic Login** | User | `GET /api/auth/google` | `?client=web` or `?client=mobile` | Default Google sign-in |
| **User Login** | User | `GET /api/auth/user/google/login` | `?client=web` or `?client=mobile` | User Google sign-in |
| **User Register** | User | `GET /api/auth/user/google/register` | `?client=web` or `?client=mobile` | User Google registration |
| **Advocate Login** | Advocate | `GET /api/auth/advocate/google/login` | `?client=web` or `?client=mobile` | Advocate Google sign-in |
| **Advocate Register** | Advocate | `GET /api/auth/advocate/google/register` | `?client=web` or `?client=mobile`&`registrationId=...` | Advocate Google registration |

> [!IMPORTANT]
> **Client Validation**:
> Arbitrary client values (e.g. `?client=xyz` or `?client=malicious-url`) are strictly rejected with `400 Bad Request` to prevent open-redirect vulnerabilities.

---

### Web OAuth Flow
1. **Initiation**: Web browser hits `GET /api/auth/google?client=web` (or `GET /api/auth/user/google/login?client=web`).
2. **Google Sign-In**: User logs in with Google.
3. **Backend Callback**: Google redirects back to backend callback (`/api/auth/user/google/login/callback`).
4. **Validation & State**: Backend validates OAuth `state`, recognizes `client === 'web'`.
5. **Success**: Backend signs JWT token, sets secure HTTP-Only `auth_token` cookie, and redirects to `${WEB_CLIENT_URL}/dashboard`.
6. **Error**: If an error occurs (e.g., account not found), backend redirects to `${WEB_CLIENT_URL}/login/user?error=<error_code>`.

---

### React Native Mobile OAuth Flow
1. **Initiation**: Mobile app triggers `WebBrowser.openAuthSessionAsync('https://your-backend-domain.com/api/auth/google?client=mobile', 'advocateconnect://')`.
2. **Google Sign-In**: User authenticates in the in-app browser sheet.
3. **Backend Callback**: Google redirects back to backend callback.
4. **Validation & State**: Backend validates OAuth `state`, recognizes `client === 'mobile'`.
5. **Success**: Backend generates a single-use 60-second exchange code and redirects the browser to:
   ```text
   advocateconnect://auth-callback?code=<single_use_code>&type=user
   ```
6. **Deep Link Capture**: React Native `WebBrowser` captures the `advocateconnect://` deep link callback.
7. **Token Exchange**: Mobile app calls `POST /api/auth/oauth/exchange` with `{ "code": "<single_use_code>" }` to receive the final JWT access token and user profile.
8. **Error**: If authentication fails, backend redirects to:
   ```text
   advocateconnect://auth-callback?error=<error_code>&type=user
   ```

-----


### Mobile Deep-Link Specifications

#### 1. Mobile Login Callback Deep Link
- **Success Format:** `advocateconnect://auth-callback?code=<single_use_exchange_code>&type=<user|advocate>`
- **Error Format:** `advocateconnect://auth-callback?error=<error_code>&type=<user|advocate>`
  - Error codes: `google_auth_failed`, `account_not_found`, `account_inactive`, `server_error`

#### 2. Mobile Registration Callback Deep Link
- **Success Format:** `advocateconnect://register-callback?step=<next_step>&registrationId=<session_id>&type=<user|advocate>&fullName=<name>&email=<email>`
- **Error Format:** `advocateconnect://register-callback?error=<error_code>&type=<user|advocate>`
  - Error codes: `account_exists`, `advocate_exists`, `session_expired`, `invalid_registration_state`, `google_auth_failed`, `server_error`

---

### Mobile OAuth Code Exchange API

After receiving `advocateconnect://auth-callback?code=...`, exchange the temporary 60-second code for JWT access tokens.

* **Endpoint:** `POST /api/auth/oauth/exchange` OR `POST /auth/oauth/exchange`
* **Rate Limiting:** OAuth limiter applied (10 requests / 10 minutes)
* **Request Headers:** `Content-Type: application/json`
* **Request Body:**
  ```json
  {
    "code": "a1b2c3d4e5f67890..."
  }
  ```
* **Success Response (200 OK):**
  ```json
  {
    "success": true,
    "message": "Login successful",
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "user": {
      "id": "uuid-string",
      "email": "user@example.com",
      "fullName": "Jane Doe",
      "accountType": "user"
    }
  }
  ```
* **Error Response (400 Bad Request):**
  ```json
  {
    "success": false,
    "message": "Invalid or expired OAuth authorization code"
  }
  ```

---

### Testing Instructions (Postman & Browser)

#### 1. Test Web Client OAuth
- Open in browser: `http://localhost:5000/api/auth/google?client=web` (or `/api/auth/user/google/login?client=web`)
- Authenticate with Google.
- **Expected Result**: Redirects to `http://localhost:5173/dashboard` with HTTP-Only cookie `auth_token` set.

#### 2. Test Mobile Client OAuth
- Open in browser / Postman: `http://localhost:5000/api/auth/google?client=mobile` (or `/api/auth/user/google/login?client=mobile`)
- Authenticate with Google.
- **Expected Result**: Redirects to `advocateconnect://auth-callback?code=<code_hex>&type=user`.
- Copy `<code_hex>` and send `POST /api/auth/oauth/exchange` with `{ "code": "<code_hex>" }` to receive JWT.

#### 3. Test Invalid Client Rejection
- Send request: `GET /api/auth/google?client=invalid_client`
- **Expected Result**: `400 Bad Request`
  ```json
  {
    "success": false,
    "message": "Invalid client. Must be \"web\" or \"mobile\""
  }
  ```

---

### Advocate Google Registration Wizard (Preserving State)
To register an Advocate using Google OAuth without losing multi-step wizard state:
1. **Pass Registration ID:** Call `GET /api/auth/advocate/google/register?client=mobile&registrationId=<session_id>`.
2. **Passport State Mapping:** Encodes `registrationId`, `client: "mobile"`, and `scheme` into base64url state parameter.
3. **Google Callback & Auto-Verification:** Upon authentication, backend sets `emailVerified = true` in the `RegistrationSession` and computes the next step.
4. **Resuming Wizard:** Backend redirects to `advocateconnect://register-callback?step=3&registrationId=<session_id>&type=advocate...` (or web URL if `client=web`), seamlessly resuming registration wizard.

---

## 6. Login APIs

### User Phone OTP Login
- **Send OTP:** `POST /api/auth/user/login/send-otp` (Body: `{ "phone": "9876543210" }`)
- **Verify OTP:** `POST /api/auth/user/login/verify-otp` (Body: `{ "phone": "9876543210", "otp": "123456" }`)

### User Email OTP Login
- **Send OTP:** `POST /api/auth/user/login/send-email-otp` (Body: `{ "email": "user@gmail.com" }`)
- **Verify OTP:** `POST /api/auth/user/login/verify-email-otp` (Body: `{ "email": "user@gmail.com", "otp": "123456" }`)

### User "Continue with Google / Gmail" Login
- **Mobile App Link:**
  ```text
  GET http://localhost:5000/api/auth/user/google/login
  ```
  - **Redirect Received in Mobile App:** `advocateconnect://auth-callback?code=<single_use_code>&type=user`
  - **Exchange Token:** Mobile app calls `POST /auth/oauth/exchange` (or `POST /api/auth/oauth/exchange`) with `{ "code": "<single_use_code>" }` to receive JWT access token.
- **Web Browser Link:**
  ```text
  GET http://localhost:5000/api/auth/user/google/login?platform=web
  ```
  - Sets HTTP-only `auth_token` cookie and redirects to `/dashboard`.

### Advocate Phone OTP Login
- **Send OTP:** `POST /api/auth/advocate/login/send-otp` (Body: `{ "phone": "9876543210" }`)
- **Verify OTP:** `POST /api/auth/advocate/login/verify-otp` (Body: `{ "phone": "9876543210", "otp": "123456" }`)

### Advocate Email & Password Login
- **Endpoint:** `POST /api/auth/advocate/login`
- **Request Body:**
  ```json
  {
    "email": "advocate@gmail.com",
    "password": "SecurePassword123"
  }
  ```
- **Response Example (200 OK):**
  ```json
  {
    "success": true,
    "message": "Login successful",
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
  }
  ```

### Advocate "Continue with Google / Gmail" Login
- **Mobile App Link:**
  ```text
  GET http://localhost:5000/api/auth/advocate/google/login
  ```
  - **Redirect Received in Mobile App:** `advocateconnect://auth-callback?code=<single_use_code>&type=advocate`
  - **Exchange Token:** Mobile app calls `POST /auth/oauth/exchange` (or `POST /api/auth/oauth/exchange`) with `{ "code": "<single_use_code>" }` to receive JWT access token.
- **Web Browser Link:**
  ```text
  GET http://localhost:5000/api/auth/advocate/google/login?platform=web
  ```
  - Sets HTTP-only `auth_token` cookie and redirects to `/dashboard`.

---

## 7. Get Current Session User Profile (`/api/auth/me`)

- **Method:** `GET`
- **Endpoint:** `/api/auth/me`
- **Requires:** `auth_token` HTTP-only Cookie OR `Authorization: Bearer <token>` Header

### User Response Structure
```json
{
  "success": true,
  "user": {
    "id": "uuid-string",
    "fullName": "Shivam Singh",
    "email": "user@example.com",
    "phone": "9876543210",
    "city": "Ghaziabad",
    "state": "Uttar Pradesh",
    "pincode": "201014",
    "type": "user"
  }
}
```

### Advocate Response Structure
```json
{
  "success": true,
  "user": {
    "id": "uuid-string",
    "fullName": "Shivam Singh",
    "email": "advocate@example.com",
    "phone": "9876543210",
    "profilePhotoUrl": "https://res.cloudinary.com/...",
    "gender": "Male",
    "barCouncilId": "MAH/1234/2024",
    "languagesSpoken": ["Hindi", "English"],
    "country": "India",
    "state": "Uttar Pradesh",
    "city": "Ghaziabad",
    "type": "advocate"
  }
}
```
*Notice: Sensitive Aadhaar numbers and password hashes are never returned.*

---

## 8. Frontend Design & Validation Requirements
Make sure the frontend enforces the following constraints before sending payloads to avoid Zod validation errors:

1. **OTP Code:** Exactly 6 digits, only numbers.
2. **Phone Number:** Exactly 10 digits, only numbers.
3. **Pincode (for User flow):** Exactly 6 digits, only numbers.
4. **Aadhaar Number (for Advocate flow):** Exactly 12 digits, only numbers.
5. **Bar Council ID:** String length 3 to 50 characters.
6. **Languages Spoken:** Non-empty array containing valid text strings.
7. **Password:** Minimum 8 characters.
8. **Gender:** Controlled selection restricted to:
   - `Male`
   - `Female`
   - `Other`
   - `Prefer not to say`
9. **Profile Photo Upload:** Use FormData to upload files:
   ```javascript
   const formData = new FormData();
   formData.append('profilePhoto', fileInput.files[0]);
   const res = await api.post('/auth/advocate/upload-profile-photo', formData);
   ```
10. **Aadhaar Masking:** Ensure Aadhaar numbers are masked on the final review step on the client side (e.g. `XXXX XXXX 1234`).

---

## 9. Advocate Profile Management

This feature enables authenticated Advocates to retrieve, complete, and update their professional profile fields (which are separate from the initial registration data).

### API Authentication & Authorization
- **Required Header/Cookie:** `auth_token` set as HTTP-only cookie.
- **Axios configuration:** `withCredentials: true` must be enabled.
- **Cross-account protection:** Advocate ID is derived directly from the authenticated JWT session. The API does not accept arbitrary Advocate IDs in the body or URL parameters.
- **Role Control:** Logged-out users receive `401 Unauthorized`. Non-Advocate accounts (e.g., standard Users) receive `403 Forbidden`.

### Endpoints Reference & Payloads

#### A. Get Profile Details
- **Method:** `GET`
- **Endpoint:** `/api/advocate/profile`
- **Response Example (200 OK):**
  ```json
  {
    "success": true,
    "advocate": {
      "id": "uuid-string",
      "fullName": "Shivam Singh",
      "email": "advocate@example.com",
      "phone": "9876543210",
      "profilePhotoUrl": "https://res.cloudinary.com/...",
      "gender": "Male",
      "barCouncilId": "MAH/1234/2024",
      "languagesSpoken": ["Hindi", "English"],
      "country": "India",
      "state": "Uttar Pradesh",
      "city": "Ghaziabad",
      "experienceYears": 5,
      "casesHandled": 120,
      "practiceAreas": ["Civil Law", "Family Law"],
      "bestPracticeArea": "Property Disputes",
      "about": "Experienced advocate specializing in civil and property disputes with a focus on practical solutions.",
      "courtPractice": ["High Court", "District Court"],
      "topCourtPractised": "Delhi High Court",
      "officeAddress": "Office No. 204, District Court Complex",
      "voiceCallPricePer15Min": 450,
      "videoCallPricePer15Min": 750,
      "offlineVisitingFee": 1000,
      "officeVisitDurationMinutes": 60,
      "type": "advocate"
    }
  }
  ```
  *Note: Sensitive fields like `passwordHash` and `aadhaarNumber` are strictly omitted from responses.*

#### B. Update Profile Fields (Partial Updates / PATCH)
- **Method:** `PATCH`
- **Endpoint:** `/api/advocate/profile`
- **Authentication:** Required (Advocate cookie session only)
- **Request Body (Direct Fields Example):**
  ```json
  {
    "experienceYears": 5,
    "casesHandled": 120,
    "practiceAreas": ["Civil Law", "Family Law"],
    "bestPracticeArea": "Property Disputes",
    "topCourtPractised": "Delhi High Court",
    "about": "Experienced advocate specializing in civil and property disputes with a focus on practical solutions.",
    "courtPractice": ["High Court", "District Court"],
    "voiceCallPricePer15Min": 450,
    "videoCallPricePer15Min": 750,
    "offlineVisitingFee": 1000,
    "officeVisitDurationMinutes": 60,
    "country": "India",
    "state": "Uttar Pradesh",
    "city": "Ghaziabad"
  }
  ```
- **Request Body (Aliases Example - Fully Supported):**
  ```json
  {
    "experience": 5,
    "casesHandled": 120,
    "practiceAreas": ["Civil Law", "Family Law"],
    "bestPracticeArea": "Property Disputes",
    "topCourtPractised": "Delhi High Court",
    "about": "Experienced advocate specializing in civil and property disputes with a focus on practical solutions.",
    "courtPractice": ["High Court"],
    "voiceCallPricePer15Min": 450,
    "videoCallPricePer15Min": 750,
    "offlineVisitingFee": 1000,
    "officeVisitDurationMinutes": 60,
    "languages": ["Hindi", "English"]
  }
  ```
- **Response Example (200 OK):**
  ```json
  {
    "success": true,
    "message": "Profile updated successfully",
    "advocate": {
      "id": "uuid-string",
      "fullName": "Shivam Singh",
      "email": "advocate@example.com",
      "gender": "Male",
      "experienceYears": 5,
      "casesHandled": 120,
      "practiceAreas": ["Civil Law", "Family Law"],
      "bestPracticeArea": "Property Disputes",
      "topCourtPractised": "Delhi High Court",
      "about": "Experienced advocate...",
      "courtPractice": ["High Court"],
      "languagesSpoken": ["Hindi", "English"],
      "country": "India",
      "state": "Uttar Pradesh",
      "city": "Ghaziabad",
      "voiceCallPricePer15Min": 450,
      "videoCallPricePer15Min": 750,
      "offlineVisitingFee": 1000,
      "officeVisitDurationMinutes": 60,
      "averageRating": 4.5,
      "totalReviews": 0
    }
  }
  ```

#### C. Upload Profile Photo
- **Method:** `POST`
- **Endpoint:** `/api/advocate/profile/photo`
- **Content-Type:** `multipart/form-data`
- **Body Form-Data:**
  - `profilePhoto`: File (JPG, JPEG, PNG, WEBP. Max size: 5MB)
- **Response Example (200 OK):**
  ```json
  {
    "success": true,
    "message": "Photo updated successfully",
    "profilePhotoUrl": "https://res.cloudinary.com/.../new-photo.png",
    "advocate": { ... }
  }
  ```

---

### Backend Validation Schema Rules (Zod)

The `advocateProfileUpdateSchema` enforces the following backend validations:
1. **Experience (`experience` or `experienceYears`):** Integer >= 0 and <= 80 (Years).
2. **Cases Handled (`casesHandled`):** Integer >= 0 and <= 100,000.
3. **Practice Areas (`practiceAreas`):** Array of non-empty strings (maximum 20 areas).
4. **Best Practice Area & Top Court Practised:** Strings, max length 100 characters.
5. **Biography (`about` / `bio`):** String, must contain between 50 and 500 words (word count, not character count, custom split-word refinement validation).
6. **Court Practice (`courtPractice`):** Array of valid text strings representing courts.
7. **Office Address (`officeAddress`):** String, 10 to 500 characters. Single address across the platform; changes by approved advocates require admin review. Note: `completeAddress` is retired and rejected with `400 Bad Request: "completeAddress is no longer supported. Use officeAddress."`.
8. **Pricing (`voiceCallPricePer15Min`, `videoCallPricePer15Min`, `offlineVisitingFee`, `officeVisitDurationMinutes`):**
   - `voiceCallPricePer15Min` and `videoCallPricePer15Min`: Positive numbers, max 2 decimals, max ₹500,000. Set to `null` to disable the calling mode.
   - `officeVisitDurationMinutes`: Integer minutes (minimum 15, maximum 480).
   - `offlineVisitingFee`: Positive number, max 2 decimals, max ₹500,000.
   - **Office Visit Pair Rule:** `offlineVisitingFee` and `officeVisitDurationMinutes` must both be set, or both be null. Setting one without the other returns `400 Bad Request`.
   - **Legacy Fields Rejection (400):** Passing `voiceCallChargePerMinute`, `voiceChargePerMinute`, `videoCallChargePerMinute`, or `videoChargePerMinute` returns `400 Bad Request` directing to the new 15-minute fields.
9. **Strict Body validation:** Unknown fields are rejected with `.strict()`.

---

### Cloudinary Photo Upload Safety Flow
When updating a photo, the backend uses a transactional sequence:
1. Upload the new file to Cloudinary.
2. If upload succeeds, update the database record (`profilePhotoUrl` and `profilePhotoPublicId`).
3. If database update succeeds, delete the old photo from Cloudinary (using the previous stored `publicId`).
4. If database update fails, delete the *new* Cloudinary asset immediately to prevent orphaned images, leaving the old image intact.

---

### End-to-End Profile Workflow

```text
Advocate Login
      ↓
GET /api/advocate/profile
      ↓
Display Existing Profile
      ↓
Click Edit Profile
      ↓
Modify Professional Information
      ↓
Optional Profile Photo Update
      ↓
PATCH /api/advocate/profile
      ↓
Backend Zod Validation
      ↓
Prisma Update
      ↓
Updated Profile
      ↓
React Refreshes Profile
```

---

## Advocate Bio Validation

Bio must contain between 50 and 500 words.

Minimum: 50 words
Maximum: 500 words

The validation is performed on the backend.

The restriction is strictly based on **word count**, not character count. Word counting trims leading and trailing whitespace and splits text by whitespace tokens (`\s+`), ensuring multiple spaces, tabs, or newlines do not incorrectly inflate the word count.

### Postman Testing Guide

#### Test 1 — 49 words (Below minimum)
**Request:** `PATCH /api/advocate/profile`
```json
{
  "bio": "word1 word2 word3 word4 word5 word6 word7 word8 word9 word10 word11 word12 word13 word14 word15 word16 word17 word18 word19 word20 word21 word22 word23 word24 word25 word26 word27 word28 word29 word30 word31 word32 word33 word34 word35 word36 word37 word38 word39 word40 word41 word42 word43 word44 word45 word46 word47 word48 word49"
}
```
**Expected Response:** `400 Bad Request`
```json
{
  "success": false,
  "message": "Bio must contain at least 50 words."
}
```

#### Test 2 — 50 words (Exact minimum boundary)
**Request:** `PATCH /api/advocate/profile`
```json
{
  "bio": "word1 word2 word3 word4 word5 word6 word7 word8 word9 word10 word11 word12 word13 word14 word15 word16 word17 word18 word19 word20 word21 word22 word23 word24 word25 word26 word27 word28 word29 word30 word31 word32 word33 word34 word35 word36 word37 word38 word39 word40 word41 word42 word43 word44 word45 word46 word47 word48 word49 word50"
}
```
**Expected Response:** `200 OK`
```json
{
  "success": true,
  "message": "Profile updated successfully"
}
```

#### Test 3 — 500 words (Exact maximum boundary)
**Request:** `PATCH /api/advocate/profile`
*(Payload containing exactly 500 whitespace-separated words)*

**Expected Response:** `200 OK`
```json
{
  "success": true,
  "message": "Profile updated successfully"
}
```

#### Test 4 — 501 words (Exceeds maximum)
**Request:** `PATCH /api/advocate/profile`
*(Payload containing 501 whitespace-separated words)*

**Expected Response:** `400 Bad Request`
```json
{
  "success": false,
  "message": "Bio must not exceed 500 words."
}
```

---

## 10. Help & Support API

This feature provides a support ticketing system. Visitors can submit tickets and lookup status without authentication. Internal viewing and management in the Admin Panel requires authenticated staff credentials with appropriate RBAC permissions (`help:view` / `help:respond`).

### API Authorization Matrix
| Feature / Route | Authentication | Visitor | User | Advocate | Admin / Staff |
| :--- | :---: | :---: | :---: | :---: | :---: |
| Submit Help concern (`POST /api/help`) | None | ✓ Allowed | ✓ Allowed | ✓ Allowed | ✓ Allowed |
| Lookup Help status (`POST /api/help/lookup`) | None | Ref ID + Email | Ref ID + Email | Ref ID + Email | Ref ID + Email |
| Admin List requests (`GET /api/admin/help`) | Bearer Token (`help:view`) | ✗ Forbidden | ✗ Forbidden | ✗ Forbidden | ✓ Allowed |
| Admin Get request details (`GET /api/admin/help/:id`) | Bearer Token (`help:view`) | ✗ Forbidden | ✗ Forbidden | ✗ Forbidden | ✓ Allowed |
| Admin Respond to request (`PATCH /api/admin/help/:id`) | Bearer Token (`help:respond`) | ✗ Forbidden | ✗ Forbidden | ✗ Forbidden | ✓ Allowed |

---

### Configurable Reference ID Format
Help Request reference IDs can be customized via environment variables without requiring code changes:

- **Environment Variable:** `HELP_REFERENCE_FORMAT` (Default: `"VKLS-{RAND6}"`)
- **Timezone:** `ID_TIMEZONE` (Default: `"Asia/Kolkata"`)
- **Charset:** `ID_RANDOM_CHARSET` (Default: `"ABCDEFGHJKLMNPQRSTUVWXYZ23456789"`, unambiguous 32-character set without `0/O/1/I`)

#### Supported Tokens
| Token | Description | Example (Oct 23, 2026 IST) |
|---|---|---|
| `{YYYY}` | 4-digit year in `ID_TIMEZONE` | `2026` |
| `{YY}` | 2-digit year in `ID_TIMEZONE` | `26` |
| `{MM}` | 2-digit month (01–12) in `ID_TIMEZONE` | `10` |
| `{DD}` | 2-digit day (01–31) in `ID_TIMEZONE` | `23` |
| `{MONTH_LETTER}` | Single-letter month code (A=Jan … L=Dec) in `ID_TIMEZONE` | `J` (for October) |
| `{RANDn}` | `n` cryptographically random chars from charset ($4 \le n \le 12$) | `{RAND6}` $\rightarrow$ `8F4K29` |

#### Format Examples
1. **Default:** `"VKLS-{RAND6}"` $\rightarrow$ `VKLS-8F4K29`
2. **Dated Year-Month:** `"HLP-{YY}{MM}-{RAND5}"` $\rightarrow$ `HLP-2610-P7X9K`
3. **Full Audit Prefix:** `"VKLS-HELP-{YYYY}-{RAND6}"` $\rightarrow$ `VKLS-HELP-2026-X7M9KW`

#### Validation Rules & Safe Fallback
- **Allowed Tokens:** Only `{YYYY}`, `{YY}`, `{MM}`, `{DD}`, `{MONTH_LETTER}`, and `{RANDn}` ($4 \le n \le 12$).
- **Mandatory Random Token:** Must contain at least one `{RANDn}` token with $n \ge 4$.
- **Allowed Literals:** Literal text between tokens can only contain uppercase `A–Z`, `0–9`, and `-`.
- **Max Length:** Maximum expanded string length must be $\le 40$ characters.
- **Fail-Safe Startup:** If an invalid template is provided in `.env`, the server logs a clear warning and automatically falls back to `"VKLS-{RAND6}"` without crashing.
- **Backward Compatibility:** Changing the format affects **only new IDs**; old IDs remain valid and searchable via exact string matching.
- **Vercel / Cloud Deployment:** On Vercel, update Environment Variables in the project settings and redeploy.

---

### Public Endpoints Reference

#### A. Submit Public Help Request
- **Method:** `POST`
- **Endpoint:** `/api/help`
- **Rate Limit:** 5 requests per 15 minutes per IP.
- **Request Body:**
  ```json
  {
    "name": "Shivam Singh",
    "email": "user@example.com",
    "phoneNumber": "9876543210",
    "concern": "I am unable to update my advocate profile. Whenever I try to save, the system returns a CORS methods block."
  }
  ```
- **Response Example (201 Created):**
  ```json
  {
    "success": true,
    "message": "Your help request has been submitted successfully.",
    "referenceId": "VKLS-8F4K29"
  }
  ```

##### Acknowledgement Email
- **When & Recipient:** Sent immediately after a help request is successfully created to the email entered in the request form. If submitted by a logged-in user without an explicit email, falls back to their account email; skipped if no email is on record. Not sent on validation errors or status updates.
- **Email Content:**
  - **Subject:** `We've received your request – {referenceId}`
  - **Preheader:** `Your reference ID is {referenceId}. Our team will get back to you soon.`
  - **Status Pill:** `✓ Request received`
  - **Heading & Greeting:** `We've received your help request` + `Dear {name},` (or `Hello,`)
  - **Dark Box:** Large monospace Reference ID + Submitted timestamp in IST (`DD Mon YYYY · H:MM AM/PM IST`).
  - **Details Table:** Name, Email, Masked Phone (`+91 88XXXXXX68`), and `Received` status chip.
  - **"Your concern" Box:** User-submitted concern text, HTML-escaped, line breaks preserved, truncated to 1000 characters with `…` if longer.
  - **Tracking Line:** `Please keep your reference ID {referenceId} for any follow-up. You can simply log in to VakeelSetu and track your request.`
  - **Plain-Text Version:** Formatted text fallback for text-only email clients.
- **BCC Configuration:** Optional `HELP_REQUEST_BCC` environment variable (comma-separated list of email addresses). Invalid addresses are ignored with a single startup/call warning.
- **Abuse Limit:** If the recipient email has already received **3 help acknowledgement emails in the last 60 minutes**, email sending is skipped (warning logged) while the help request is saved normally.
- **Exactly-Once Delivery & Retry:**
  - Sent with an atomic database claim on `HelpRequest.acknowledgementEmailSentAt`.
  - Non-blocking 8-second timeout: failure/timeout resets the timestamp to `null` so the reconcile cron can retry.
  - Background reconcile cron (`GET /api/internal/cron/payments-reconcile`) automatically retries unsent help request acknowledgements created in the last 48 hours.
- **Manual Local Testing:**
  1. Set up SMTP or test credentials in `.env`.
  2. Send `POST /api/help` with `{ "name": "Test User", "email": "your-email@example.com", "phoneNumber": "9876543210", "concern": "Testing acknowledgement email" }`.
  3. Verify `201 Created` with a `referenceId` and check recipient inbox (or run `node scripts/preview-emails.js` to inspect `tmp/email-previews/help-request-received.html`).


#### B. Public Lookup Request Status
- **Method:** `POST`
- **Endpoint:** `/api/help/lookup`
- **Rate Limit:** 5 requests per 15 minutes per IP.
- **Request Body:**
  ```json
  {
    "referenceId": "VKLS-8F4K29",
    "email": "user@example.com"
  }
  ```
- **Response Example (200 OK):**
  ```json
  {
    "success": true,
    "helpRequest": {
      "id": "help-request-uuid",
      "referenceId": "VKLS-8F4K29",
      "name": "Shivam Singh",
      "email": "user@example.com",
      "phoneNumber": "9876543210",
      "concern": "I am unable to update my advocate profile...",
      "response": "Resolved the method block. Please check again.",
      "status": "RESOLVED",
      "createdAt": "2026-08-17T15:20:00.000Z",
      "updatedAt": "2026-08-17T15:30:00.000Z",
      "respondedAt": "2026-08-17T15:30:00.000Z"
    }
  }
  ```
  *(Note: Internal responder fields like `respondedById`, `respondedByType`, and `respondedByName` are strictly omitted from public lookup responses to protect staff privacy.)*

#### C. Get Practice Areas List
- **Method:** `GET`
- **Endpoint:** `/api/practice-areas`
- **Response Example (200 OK):**
  ```json
  {
    "success": true,
    "practiceAreas": [
      {
        "id": "pa-uuid-1",
        "name": "Criminal Law"
      },
      {
        "id": "pa-uuid-2",
        "name": "Civil Law"
      }
    ]
  }
  ```

#### D. Get Courts List
- **Method:** `GET`
- **Endpoint:** `/api/courts`
- **Response Example (200 OK):**
  ```json
  {
    "success": true,
    "courts": [
      {
        "id": "c-uuid-1",
        "name": "Supreme Court of India"
      },
      {
        "id": "c-uuid-2",
        "name": "Delhi High Court"
      }
    ]
  }
  ```

---

### Admin Endpoints Reference

#### A. List and Filter Help Requests (Paginated)
- **Method:** `GET`
- **Endpoint:** `/api/admin/help`
- **Authentication:** `Bearer <token>` (Admin or Staff with `help:view` permission).
- **Query Params:**
  - `page`: default 1
  - `limit`: default 20 (capped at max 100)
  - `status`: OPEN, IN_PROGRESS, RESOLVED, CLOSED (optional filter)
  - `email`: optional text filter
  - `referenceId`: optional exact filter
  - `search`: optional search across name, email, phoneNumber, referenceId, and concern
- **Response Example (200 OK):**
  ```json
  {
    "success": true,
    "helpRequests": [
      {
        "id": "help-request-uuid",
        "referenceId": "VKLS-8F4K29",
        "name": "Shivam Singh",
        "email": "user@example.com",
        "phoneNumber": "9876543210",
        "concern": "I am unable to update my advocate profile...",
        "response": null,
        "status": "OPEN",
        "respondedById": null,
        "respondedByType": null,
        "respondedByName": null,
        "createdAt": "2026-08-17T15:20:00.000Z",
        "updatedAt": "2026-08-17T15:20:00.000Z",
        "respondedAt": null
      }
    ],
    "counts": {
      "OPEN": 1,
      "IN_PROGRESS": 0,
      "RESOLVED": 0,
      "CLOSED": 0,
      "total": 1
    },
    "pagination": {
      "total": 1,
      "page": 1,
      "limit": 20,
      "totalPages": 1
    }
  }
  ```

#### B. Get Help Request Details
- **Method:** `GET`
- **Endpoint:** `/api/admin/help/:id`
- **Authentication:** `Bearer <token>` (Admin or Staff with `help:view` permission).
- **Response Example (200 OK):**
  ```json
  {
    "success": true,
    "helpRequest": {
      "id": "help-request-uuid",
      "referenceId": "VKLS-8F4K29",
      "name": "Shivam Singh",
      "email": "user@example.com",
      "phoneNumber": "9876543210",
      "concern": "I am unable to update my advocate profile...",
      "response": "Resolved the method block. Please check again.",
      "status": "RESOLVED",
      "respondedById": "admin",
      "respondedByType": "ADMIN",
      "respondedByName": "System Administrator",
      "createdAt": "2026-08-17T15:20:00.000Z",
      "updatedAt": "2026-08-17T15:30:00.000Z",
      "respondedAt": "2026-08-17T15:30:00.000Z"
    }
  }
  ```

#### C. Respond to Help Request
- **Method:** `PATCH`
- **Endpoint:** `/api/admin/help/:id`
- **Authentication:** `Bearer <token>` (Admin or Staff with `help:respond` permission).
- **Request Body:**
  ```json
  {
    "response": "Resolved the method block. Please check again.",
    "status": "RESOLVED"
  }
  ```
- **Response Example (200 OK):**
  ```json
  {
    "success": true,
    "message": "Help request response submitted successfully",
    "helpRequest": {
      "id": "help-request-uuid",
      "referenceId": "VKLS-8F4K29",
      "name": "Shivam Singh",
      "email": "user@example.com",
      "phoneNumber": "9876543210",
      "concern": "I am unable to update my advocate profile...",
      "status": "RESOLVED",
      "response": "Resolved the method block. Please check again.",
      "respondedById": "admin",
      "respondedByType": "ADMIN",
      "respondedByName": "System Administrator",
      "respondedAt": "2026-08-17T15:30:00.000Z",
      "createdAt": "2026-08-17T15:20:00.000Z",
      "updatedAt": "2026-08-17T15:30:00.000Z"
    }
  }
  ```

---

### Zod Validation Rules (`help.validator.js`)
1. **Public Help Request Schema:**
   - `name`: string, required, trimmed, min 2, max 100 characters.
   - `email`: string, required, trimmed, valid email address format.
   - `phoneNumber`: string, required, trimmed, min 7, max 20 characters.
   - `concern`: string, required, trimmed, min 10, max 2000 characters.
2. **Public Lookup Schema:**
   - `referenceId`: string, required, trimmed.
   - `email`: string, required, trimmed, valid email address format.
3. **Admin Response Schema:**
   - `response`: string, required, trimmed, min 1, max 2000 characters.
   - `status`: enum restricted to `['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED']`.

---

### Postman Testing Workflow

#### 1. Public Ticket Submission
1. Open Postman, make a request `POST {{BASE_URL}}/api/help`.
2. Do not supply cookies or authorization headers.
3. Request Body:
   ```json
   {
     "name": "Test Visitor",
     "email": "test@example.com",
     "phoneNumber": "9876543210",
     "concern": "I am experiencing issues logging in using Google OAuth."
   }
   ```
4. Click send and verify it returns a secure Reference ID (e.g. `VKLS-A3B9X1`).

#### 2. Public Status Lookup
1. Make a request `POST {{BASE_URL}}/api/help/lookup`.
2. Body:
   ```json
   {
     "referenceId": "VKLS-A3B9X1",
     "email": "test@example.com"
   }
   ```
3. Send and verify it loads the concern and `"OPEN"` status.
4. Try with a different email (e.g. `wrong@example.com`). Verify it returns `404 Not Found`.

#### 3. Admin Response
1. Make a request `PATCH {{BASE_URL}}/api/admin/help/{{TICKET_DATABASE_UUID}}`.
2. Under Headers tab, add:
   - Key: `Authorization`
   - Value: `Bearer {{admin_token}}`
3. Request Body:
   ```json
   {
     "response": "Resolved the issue. Please try again.",
     "status": "RESOLVED"
   }
   ```
4. Send and verify it returns `200 OK` with responder audit details (`respondedById`, `respondedByType`, `respondedByName`).
5. Re-run step 2 (Public Status Lookup) and verify `status` is now `RESOLVED` and `response` contains the reply text, while responder internal fields are not exposed.

---

### My Help Requests (tracking)

Logged-in **Users** (`USER`) and **Advocates** (`ADVOCATE`) can view and search their own help requests and track a status timeline.

#### Rules
- **Create (`POST /api/help`)**: Publicly accessible (no 401 on missing/invalid tokens). If a valid `USER` or `ADVOCATE` token is provided, the request is linked to `userId` or `advocateId` automatically; otherwise it is created as a guest request.
- **Lazy Email Linking**: Unowned guest requests (`userId IS NULL AND advocateId IS NULL`) whose `email` matches a logged-in account's **verified** email (`emailVerified === true`, case-insensitive) are automatically linked to that account on their first `my-requests` list or detail call. Accounts with `emailVerified: false` never match or link guest requests.
- **Own Requests Only**: Tracking endpoints require `USER` or `ADVOCATE` authentication. Searching for or viewing another person's `referenceId` returns `404` `"Request not found."` (identical to a non-existent ID).
- **Not Included**: User replies, ticket reopening, status-change/reply emails (only the existing request-received acknowledgement email is sent), guest tracking on these endpoints, and multi-message threads.

#### Status Mapping & Timeline Rules
| Internal `HelpRequestStatus` | API `status` | API `statusLabel` | `timeline` `reached` steps |
|---|---|---|---|
| `OPEN` | `RECEIVED` | `Received` | `RECEIVED` |
| `IN_PROGRESS` | `IN_PROGRESS` | `In progress` | `RECEIVED`, `IN_PROGRESS` |
| `RESOLVED` / `CLOSED` | `RESOLVED` | `Resolved` | `RECEIVED`, `IN_PROGRESS`, `RESOLVED` |
| *Unknown* | `RECEIVED` *(logged warning)* | `Received` | `RECEIVED` |

- `inProgressAt` is set once when staff/admin first moves a request to `IN_PROGRESS`; `resolvedAt` is set once when first moved to `RESOLVED` or `CLOSED`. Existing timestamps are never overwritten.
- **Legacy requests**: Requests created before these columns existed have `inProgressAt: null` and `resolvedAt: null`; `timeline[].reached` still reflects the current `status`, while `at` is `null` for steps reached prior to this change.

#### Never-Returned Fields
Whitelisted responses strictly exclude: `respondedById`, `respondedByType`, `respondedByName` (staff identity is always masked as `"VakeelSetu Support"`), `userId`, `advocateId`, `acknowledgementEmailSentAt`, `email`, `phoneNumber`, `name`, internal/admin fields, and any other user's data.

#### 1. List My Help Requests
- **Endpoint:** `GET /api/help/my-requests`
- **Authentication:** `Bearer <token>` or `auth_token` cookie (`USER` or `ADVOCATE` only)
- **Rate Limit:** `60` requests/minute per user (`429` when exceeded)
- **Query Params:**
  - `status`: `ALL` (default) | `RECEIVED` | `IN_PROGRESS` | `RESOLVED`
  - `search`: reference ID filter (trimmed, uppercased; exact or prefix match within the user's own requests)
  - `page`: integer >= 1 (default `1`)
  - `limit`: integer 1..50 (default `10`, max `50`)
- **Success Response (`200 OK`):**
  ```json
  {
    "success": true,
    "requests": [
      {
        "referenceId": "VSH-5SVQFS",
        "submittedAt": "2026-11-28T11:54:00.000Z",
        "status": "IN_PROGRESS",
        "statusLabel": "In progress",
        "hasResponse": true,
        "lastUpdatedAt": "2026-11-29T06:10:00.000Z"
      }
    ],
    "counts": {
      "ALL": 3,
      "RECEIVED": 1,
      "IN_PROGRESS": 1,
      "RESOLVED": 1
    },
    "pagination": {
      "page": 1,
      "limit": 10,
      "total": 3,
      "totalPages": 1,
      "hasNextPage": false
    }
  }
  ```

#### 2. Get My Help Request Detail
- **Endpoint:** `GET /api/help/my-requests/:referenceId`
- **Authentication:** `Bearer <token>` or `auth_token` cookie (`USER` or `ADVOCATE` only)
- **Rate Limit:** `60` requests/minute per user (`429` when exceeded)
- **Validation:** `:referenceId` is trimmed and uppercased and must match `^[A-Z0-9-]{4,30}$` (`400` otherwise).
- **Success Response (`200 OK`):**
  ```json
  {
    "success": true,
    "request": {
      "referenceId": "VSH-5SVQFS",
      "submittedAt": "2026-11-28T11:54:00.000Z",
      "concern": "Unable to download my consultation receipt.",
      "status": "IN_PROGRESS",
      "statusLabel": "In progress",
      "timeline": [
        { "status": "RECEIVED", "label": "Received", "reached": true, "at": "2026-11-28T11:54:00.000Z" },
        { "status": "IN_PROGRESS", "label": "In progress", "reached": true, "at": "2026-11-29T06:10:00.000Z" },
        { "status": "RESOLVED", "label": "Resolved", "reached": false, "at": null }
      ],
      "response": {
        "from": "VakeelSetu Support",
        "message": "We are reviewing your transaction and will update you shortly.",
        "respondedAt": "2026-11-29T06:10:00.000Z"
      },
      "lastUpdatedAt": "2026-11-29T06:10:00.000Z"
    }
  }
  ```
  - `response` is `null` when no staff reply has been added yet.

#### Error Responses
- `400 Bad Request`: invalid `referenceId` format or invalid query parameters.
- `401 Unauthorized`: missing, expired, or invalid authentication token.
- `403 Forbidden`: authenticated with a role other than `USER` or `ADVOCATE` (e.g., `ADMIN` or `STAFF`).
- `404 Not Found`: `{ "success": false, "message": "Request not found." }` (non-existent or belongs to another user).
- `429 Too Many Requests`: rate limit of 60 requests/minute exceeded.

#### Postman Testing Scenarios (My Help Requests)
1. **Logged-in user create & list:** Authenticate as a `USER`, call `POST {{BASE_URL}}/api/help`, then `GET {{BASE_URL}}/api/help/my-requests` -> the new request appears at the top.
2. **Guest create + verified email lazy link:** Submit `POST {{BASE_URL}}/api/help` without a token using the same email as a verified `USER` -> call `GET {{BASE_URL}}/api/help/my-requests` as that user -> the request appears and is now linked.
3. **Cross-user isolation:** Log in as a different `USER` and call `GET {{BASE_URL}}/api/help/my-requests/{{REFERENCE_ID}}` -> returns `404` `"Request not found."`.
4. **Status timeline & response:** As Staff/Admin, `PATCH {{BASE_URL}}/api/admin/help/{{ID}}` with `status: "IN_PROGRESS"` -> user detail shows `timeline[1].at` (`inProgressAt`). Staff updates to `status: "RESOLVED"` with a `response` -> user detail shows `status: "RESOLVED"`, `timeline[2].at` (`resolvedAt`), and `response.from: "VakeelSetu Support"`.
5. **Advocate flow:** Repeat steps 1–4 using an `ADVOCATE` token -> behaves identically.
6. **Unauthenticated access:** Call `GET {{BASE_URL}}/api/help/my-requests` with no token -> `401 Unauthorized`.
7. **Case-insensitive reference ID:** Call `GET {{BASE_URL}}/api/help/my-requests/{{lowercase_ref_id}}` -> `200 OK`.
8. **Guest create regression:** Call `POST {{BASE_URL}}/api/help` with no token (or an invalid token) -> `201 Created` with `referenceId` as before.

---

### My Help Requests (tracking)

Logged-in **Users** (`USER`) and **Advocates** (`ADVOCATE`) can view and search their own help requests and track a status timeline.

#### Rules
- **Create (`POST /api/help`)**: Publicly accessible (no 401 on missing/invalid tokens). If a valid `USER` or `ADVOCATE` token is provided, the request is linked to `userId` or `advocateId` automatically; otherwise it is created as a guest request.
- **Lazy Email Linking**: Unowned guest requests (`userId IS NULL AND advocateId IS NULL`) whose `email` matches a logged-in account's **verified** email (`emailVerified === true`, case-insensitive) are automatically linked to that account on their first `my-requests` list or detail call. Accounts with `emailVerified: false` never match or link guest requests.
- **Own Requests Only**: Tracking endpoints require `USER` or `ADVOCATE` authentication. Searching for or viewing another person's `referenceId` returns `404` `"Request not found."` (identical to a non-existent ID).
- **Not Included**: User replies, ticket reopening, status-change/reply emails (only the existing request-received acknowledgement email is sent), guest tracking on these endpoints, and multi-message threads.

#### Status Mapping & Timeline Rules
| Internal `HelpRequestStatus` | API `status` | API `statusLabel` | `timeline` `reached` steps |
|---|---|---|---|
| `OPEN` | `RECEIVED` | `Received` | `RECEIVED` |
| `IN_PROGRESS` | `IN_PROGRESS` | `In progress` | `RECEIVED`, `IN_PROGRESS` |
| `RESOLVED` / `CLOSED` | `RESOLVED` | `Resolved` | `RECEIVED`, `IN_PROGRESS`, `RESOLVED` |
| *Unknown* | `RECEIVED` *(logged warning)* | `Received` | `RECEIVED` |

- `inProgressAt` is set once when staff/admin first moves a request to `IN_PROGRESS`; `resolvedAt` is set once when first moved to `RESOLVED` or `CLOSED`. Existing timestamps are never overwritten.
- **Legacy requests**: Requests created before these columns existed have `inProgressAt: null` and `resolvedAt: null`; `timeline[].reached` still reflects the current `status`, while `at` is `null` for steps reached prior to this change.

#### Never-Returned Fields
Whitelisted responses strictly exclude: `respondedById`, `respondedByType`, `respondedByName` (staff identity is always masked as `"VakeelSetu Support"`), `userId`, `advocateId`, `acknowledgementEmailSentAt`, `email`, `phoneNumber`, `name`, internal/admin fields, and any other user's data.

#### 1. List My Help Requests
- **Endpoint:** `GET /api/help/my-requests`
- **Authentication:** `Bearer <token>` or `auth_token` cookie (`USER` or `ADVOCATE` only)
- **Rate Limit:** `60` requests/minute per user (`429` when exceeded)
- **Query Params:**
  - `status`: `ALL` (default) | `RECEIVED` | `IN_PROGRESS` | `RESOLVED`
  - `search`: reference ID filter (trimmed, uppercased; exact or prefix match within the user's own requests)
  - `page`: integer >= 1 (default `1`)
  - `limit`: integer 1..50 (default `10`, max `50`)
- **Success Response (`200 OK`):**
  ```json
  {
    "success": true,
    "requests": [
      {
        "referenceId": "VSH-5SVQFS",
        "submittedAt": "2026-11-28T11:54:00.000Z",
        "status": "IN_PROGRESS",
        "statusLabel": "In progress",
        "hasResponse": true,
        "lastUpdatedAt": "2026-11-29T06:10:00.000Z"
      }
    ],
    "counts": {
      "ALL": 3,
      "RECEIVED": 1,
      "IN_PROGRESS": 1,
      "RESOLVED": 1
    },
    "pagination": {
      "page": 1,
      "limit": 10,
      "total": 3,
      "totalPages": 1,
      "hasNextPage": false
    }
  }
  ```

#### 2. Get My Help Request Detail
- **Endpoint:** `GET /api/help/my-requests/:referenceId`
- **Authentication:** `Bearer <token>` or `auth_token` cookie (`USER` or `ADVOCATE` only)
- **Rate Limit:** `60` requests/minute per user (`429` when exceeded)
- **Validation:** `:referenceId` is trimmed and uppercased and must match `^[A-Z0-9-]{4,30}$` (`400` otherwise).
- **Success Response (`200 OK`):**
  ```json
  {
    "success": true,
    "request": {
      "referenceId": "VSH-5SVQFS",
      "submittedAt": "2026-11-28T11:54:00.000Z",
      "concern": "Unable to download my consultation receipt.",
      "status": "IN_PROGRESS",
      "statusLabel": "In progress",
      "timeline": [
        { "status": "RECEIVED", "label": "Received", "reached": true, "at": "2026-11-28T11:54:00.000Z" },
        { "status": "IN_PROGRESS", "label": "In progress", "reached": true, "at": "2026-11-29T06:10:00.000Z" },
        { "status": "RESOLVED", "label": "Resolved", "reached": false, "at": null }
      ],
      "response": {
        "from": "VakeelSetu Support",
        "message": "We are reviewing your transaction and will update you shortly.",
        "respondedAt": "2026-11-29T06:10:00.000Z"
      },
      "lastUpdatedAt": "2026-11-29T06:10:00.000Z"
    }
  }
  ```
  - `response` is `null` when no staff reply has been added yet.

#### Error Responses
- `400 Bad Request`: invalid `referenceId` format or invalid query parameters.
- `401 Unauthorized`: missing, expired, or invalid authentication token.
- `403 Forbidden`: authenticated with a role other than `USER` or `ADVOCATE` (e.g., `ADMIN` or `STAFF`).
- `404 Not Found`: `{ "success": false, "message": "Request not found." }` (non-existent or belongs to another user).
- `429 Too Many Requests`: rate limit of 60 requests/minute exceeded.

#### Postman Testing Scenarios (My Help Requests)
1. **Logged-in user create & list:** Authenticate as a `USER`, call `POST {{BASE_URL}}/api/help`, then `GET {{BASE_URL}}/api/help/my-requests` -> the new request appears at the top.
2. **Guest create + verified email lazy link:** Submit `POST {{BASE_URL}}/api/help` without a token using the same email as a verified `USER` -> call `GET {{BASE_URL}}/api/help/my-requests` as that user -> the request appears and is now linked.
3. **Cross-user isolation:** Log in as a different `USER` and call `GET {{BASE_URL}}/api/help/my-requests/{{REFERENCE_ID}}` -> returns `404` `"Request not found."`.
4. **Status timeline & response:** As Staff/Admin, `PATCH {{BASE_URL}}/api/admin/help/{{ID}}` with `status: "IN_PROGRESS"` -> user detail shows `timeline[1].at` (`inProgressAt`). Staff updates to `status: "RESOLVED"` with a `response` -> user detail shows `status: "RESOLVED"`, `timeline[2].at` (`resolvedAt`), and `response.from: "VakeelSetu Support"`.
5. **Advocate flow:** Repeat steps 1–4 using an `ADVOCATE` token -> behaves identically.
6. **Unauthenticated access:** Call `GET {{BASE_URL}}/api/help/my-requests` with no token -> `401 Unauthorized`.
7. **Case-insensitive reference ID:** Call `GET {{BASE_URL}}/api/help/my-requests/{{lowercase_ref_id}}` -> `200 OK`.
8. **Guest create regression:** Call `POST {{BASE_URL}}/api/help` with no token (or an invalid token) -> `201 Created` with `referenceId` as before.

---

## Lawyer Directory - Method: `GET`
- **Endpoint:** `/api/advocates`
- **Authentication:** Optional (Supports Guest Users & Authenticated Users)
  * **Guest Users:** Default listing and sorting (or manual filters).
  * **Authenticated Users:** If the user is logged in as a Client/User (via `auth_token` cookie), their location coordinates (`latitude`/`longitude` or resolved `pincode`) are automatically resolved and used to sort matching advocates nearest-first by default (when no explicit manual `sort` parameter is provided).
- **Query Parameters:**
  - `page`: Page number (default: `1`)
  - `limit`: Number of advocates per page (default: `12`)
  - `search`: Case-insensitive search on Name, Top Court Practised, City, State, and exact match on Practice Areas.
  - `sort`: `rating` (sort by rating descending), `experience` (sort by experience descending), `casesHandled` (sort by cases handled descending). Ignored for proximity sorting when `pincode` is supplied or when an authenticated user location is available and the default sort option is selected.
  - `practiceArea`: Filter by practice area name string.
  - `practiceAreaId`: Filter by practice area ID.
  - `topCourtPractised`: Filter by top court practised name string.
  - `topCourtPractisedId`: Filter by top court practised ID.
  - `bestPracticeArea`: Filter by best practice area name.
  - `courtPractice`: Filter by specific court practice (e.g., array item matches).
  - `state`: Filter by state.
  - `city`: Filter by city.
  - `experienceYears`: Filter by minimum years of experience (greater than or equal).
  - `rating`: Filter by minimum average rating (e.g. `4.5`).
  - `pincode`: Optional 6-digit numeric Indian pincode (e.g. `110001`). If supplied, overrides user location and calculates distance to each advocate using the Haversine formula and sorts results by nearest distance first.

#### Proximity Sorting & Distance Calculation
* **Location Resolution:** 
  1. If `pincode` query param is supplied, it is resolved first (manually overridden).
  2. Otherwise, if the user is authenticated, the backend looks up their user profile. If `latitude` and `longitude` are present, they are used directly. If only a `pincode` is present on the user, it is resolved.
* **Distance Sorting:**
  * Distance is calculated in kilometers using the Haversine formula ($R = 6371\text{ km}$).
  * Advocates with resolved location coordinates will have their distance computed.
  * If a manual `sort` key is selected (e.g., experience or rating), results are sorted by that key instead, but the calculated distance is still attached to the results if reference coordinates are available.
  * Advocates with no coordinate data are placed at the end of the list (distance is set to `null`).

#### Postman Testing Guide

##### Test 1 — Public Guest Listing (No Authentication)
* **Method:** `GET`
* **URL:** `{{BASE_URL}}/api/advocates`
* **Expected Response:** `200 OK`. Returns advocates sorted by creation date descending. No `distance` field is present.

##### Test 2 — Authenticated User Proximity Sorting (Delhi User)
* **Method:** `GET`
* **URL:** `{{BASE_URL}}/api/advocates`
* **Headers:** Pass the HTTP-only cookie `auth_token` for a user located in Delhi (e.g. `client.rahul@example.com`).
* **Expected Response:** `200 OK`. Returns advocates sorted with nearest (Delhi advocates) first. Each advocate has a `"distance"` key showing kilometers from the user.

##### Test 3 — Authenticated User + Practice Area Filter
* **Method:** `GET`
* **URL:** `{{BASE_URL}}/api/advocates?practiceArea=Criminal%20Law`
* **Headers:** Pass the HTTP-only cookie `auth_token`.
* **Expected Response:** `200 OK`. Returns only advocates who practice `Criminal Law`, ordered by proximity to the logged-in user.

##### Test 4 — Manual Pincode Override (Overriding Logged-in User Location)
* **Method:** `GET`
* **URL:** `{{BASE_URL}}/api/advocates?pincode=400001`
* **Headers:** Pass the HTTP-only cookie `auth_token` for a Delhi user.
* **Expected Response:** `200 OK`. Returns advocates sorted by distance to Mumbai (`400001`) instead of the user's location in Delhi.

##### Test 5 — Authenticated User with Manual Sort Override
* **Method:** `GET`
* **URL:** `{{BASE_URL}}/api/advocates?sort=experience`
* **Headers:** Pass the HTTP-only cookie `auth_token`.
* **Expected Response:** `200 OK`. Returns advocates sorted by experience descending. The `"distance"` field is still calculated and attached to each record.

##### Test 6 — Invalid Pincode Format
* **Method:** `GET`
* **URL:** `{{BASE_URL}}/api/advocates?pincode=1100` (less than 6 digits) or `pincode=ABC001` (non-numeric)
* **Expected Response:** `400 Bad Request`.

##### Test 7 — Unknown Pincode
* **Method:** `GET`
* **URL:** `{{BASE_URL}}/api/advocates?pincode=999999`
* **Expected Response:** `400 Bad Request`.

##### Test 8 — Pagination
* **Method:** `GET`
* **URL:** `{{BASE_URL}}/api/advocates?page=2&limit=5`
* **Expected Response:** `200 OK`. Returns the next slice of proximity-sorted advocates. Sorting occurs before pagination.

- **Response Example (200 OK):**
  ```json
  {
    "success": true,
    "advocates": [
      {
        "id": "uuid-string",
        "fullName": "Advocate Name",
        "profilePhotoUrl": "...",
        "experienceYears": 8,
        "casesHandled": 145,
        "practiceAreas": ["Criminal Law", "Civil Law"],
        "bestPracticeArea": "Criminal Litigation",
        "courtPractice": ["High Court"],
        "topCourtPractised": "Delhi High Court",
        "languagesSpoken": ["Hindi", "English"],
        "country": "India",
        "state": "Uttar Pradesh",
        "city": "Ghaziabad",
        "voiceCallPricePer15Min": 450,
        "videoCallPricePer15Min": 750,
        "offlineVisitingFee": 1000,
        "officeVisitDurationMinutes": 60,
        "averageRating": 4.6,
        "totalReviews": 28
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 12,
      "total": 1,
      "totalPages": 1
    }
  }
  ```

### 2. Get Public Lawyer Profile
- **Method:** `GET`
- **Endpoint:** `/api/advocates/:id`
- **Authentication:** None (Public)
- **Response Example (200 OK):**
  ```json
  {
    "success": true,
    "advocate": {
      "id": "uuid-string",
      "fullName": "Advocate Name",
      "profilePhotoUrl": "...",
      "gender": "MALE",
      "experienceYears": 8,
      "casesHandled": 145,
      "practiceAreas": ["Criminal Law", "Civil Law"],
      "bestPracticeArea": "Criminal Litigation",
      "courtPractice": ["High Court"],
      "topCourtPractised": "Delhi High Court",
      "languagesSpoken": ["Hindi", "English"],
      "country": "India",
      "state": "Uttar Pradesh",
      "city": "Ghaziabad",
      "officeAddress": "District Court Complex",
      "voiceCallPricePer15Min": 450,
      "videoCallPricePer15Min": 750,
      "offlineVisitingFee": 1000,
      "officeVisitDurationMinutes": 60,
      "averageRating": 4.6,
      "totalReviews": 28
    }
  }
  ```

### Review & Rating Rules & Constraints
- **Review Rating Range:** Individual reviews can only have integer ratings from `0` to `5` inclusive.
- **Average-Rating Calculation:** The average rating of an advocate is calculated as the sum of all their review ratings divided by the total number of reviews.
- **Rounding Rule:** The calculated average is rounded to exactly **one decimal place** using standard round half-up behavior. E.g., `4.34` rounds to `4.3`, `4.35` to `4.4`, `4.36` to `4.4`, and `5` to `5.0` (which is formatted to one decimal place on display).
- **Reviewing Constraints:**
  - Only authenticated standard Users can submit, edit, or delete reviews.
  - Advocates cannot submit reviews.
  - A standard User can review a specific Advocate only once (enforced by a database unique constraint `@@unique([userId, advocateId])`).

### 3. Get Lawyer Reviews
- **Method:** `GET`
- **Endpoint:** `/api/advocates/:id/reviews`
- **Authentication:** None (Public)
- **Query Parameters:**
  - `page`: Page number (default: `1`)
  - `limit`: Reviews per page (default: `10`)
- **Response Example (200 OK):**
  ```json
  {
    "success": true,
    "reviews": [
      {
        "id": "uuid-string",
        "rating": 5,
        "reviewText": "Very professional advocate.",
        "createdAt": "2026-08-15T00:00:00.000Z",
        "user": {
          "fullName": "Shivam Singh"
        }
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 10,
      "total": 1,
      "totalPages": 1
    },
    "summary": {
      "averageRating": 5.0,
      "totalReviews": 1,
      "distribution": {
        "0": 0,
        "1": 0,
        "2": 0,
        "3": 0,
        "4": 0,
        "5": 1
      }
    }
  }
  ```

### 4. Create Review
- **Method:** `POST`
- **Endpoint:** `/api/advocates/:advocateId/review`
- **Authentication:** Required (User accounts only)
- **Request Body:**
  ```json
  {
    "rating": 5,
    "reviewText": "The advocate was professional and explained everything clearly."
  }
  ```
- **Response Example (201 Created):**
  ```json
  {
    "success": true,
    "message": "Review submitted successfully.",
    "review": {
      "id": "uuid-string",
      "userId": "user-uuid",
      "advocateId": "adv-uuid",
      "rating": 5,
      "reviewText": "..."
    }
  }
  ```

### 5. Update Review
- **Method:** `PATCH`
- **Endpoint:** `/api/advocates/:advocateId/review`
- **Authentication:** Required (User accounts only, owner only)
- **Request Body:** Same as Create.

### 6. Delete Review
- **Method:** `DELETE`
- **Endpoint:** `/api/advocates/:advocateId/review`
- **Authentication:** Required (User accounts only, owner only)

---

## 9. Aadhaar DigiLocker Verification & Lockout (Advocate registration Step 4)

To complete the profile registration, advocates must verify their Aadhaar using IDSPay DigiLocker KYC. The backend enforces a 3-attempt failure limit and a 24-hour lockout.

### 1. Initiate Verification
- **Method:** `POST`
- **Endpoint:** `/api/auth/advocate/aadhaar/initiate`
- **Request Body:**
  ```json
  {
    "registrationId": "<registrationId>",
    "aadhaarNumber": "123456789012"
  }
  ```
- **Response Example (200 OK - Successful Initiation):**
  ```json
  {
    "success": true,
    "clientId": "mock_success_id",
    "url": "http://localhost:5173/digilocker-mock-success"
  }
  ```
- **Response Example (400 Bad Request - Malformed Aadhaar, increments failed attempts):**
  ```json
  {
    "success": false,
    "message": "Aadhaar number must be exactly 12 digits.",
    "remainingAttempts": 2,
    "blocked": false,
    "blockedUntil": null
  }
  ```
- **Response Example (403 Forbidden - Locked Out):**
  ```json
  {
    "success": false,
    "message": "Aadhaar verification is temporarily blocked. Please try again after 24 hours.",
    "blocked": true,
    "blockedUntil": "2026-08-21T10:30:00.000Z"
  }
  ```

### 2. Fetch Verification Status
- **Method:** `POST`
- **Endpoint:** `/api/auth/advocate/aadhaar/verify`
- **Request Body:**
  ```json
  {
    "registrationId": "<registrationId>",
    "clientId": "mock_success_id"
  }
  ```
- **Response Example (200 OK - Successful Verification):**
  ```json
  {
    "success": true,
    "aadhaarVerified": true,
    "message": "Aadhaar verified successfully."
  }
  ```
- **Response Example (400 Bad Request - Verification failed / not completed):**
  ```json
  {
    "success": false,
    "message": "Aadhaar verification failed.",
    "remainingAttempts": 1,
    "blocked": false,
    "blockedUntil": null
  }
  ```

---

# Aadhaar Verification Attempt Limit - Postman Testing

Follow these steps in Postman to verify the 3-attempt limit and 24-hour lockout.

### Prerequisites
1. Start Advocate registration using `POST /api/auth/advocate/register/start`.
2. Extract the returned `<registrationId>`.
3. Complete Email verification and Phone verification steps to unlock the professional information stage.

---

### Test 1 — First Failed Verification (Incorrect/Fail Aadhaar)
- **Method:** `POST`
- **Endpoint:** `/api/auth/advocate/aadhaar/initiate`
- **Body:**
  ```json
  {
    "registrationId": "<registrationId>",
    "aadhaarNumber": "123456789000"
  }
  ```
  *(Returns `clientId: "mock_fail_id"`, which simulates a failed DigiLocker validation).*
- Check status using:
- **Method:** `POST`
- **Endpoint:** `/api/auth/advocate/aadhaar/verify`
- **Body:**
  ```json
  {
    "registrationId": "<registrationId>",
    "clientId": "mock_fail_id"
  }
  ```
- **Expected Response:**
  ```json
  {
    "success": false,
    "message": "Aadhaar verification failed.",
    "remainingAttempts": 2,
    "blocked": false,
    "blockedUntil": null
  }
  ```

---

### Test 2 — Second Failed Verification (Incorrect format)
- **Method:** `POST`
- **Endpoint:** `/api/auth/advocate/aadhaar/initiate`
- **Body:**
  ```json
  {
    "registrationId": "<registrationId>",
    "aadhaarNumber": "12345"
  }
  ```
  *(Invalid 5-digit string triggers validation failure, which counts as an attempt).*
- **Expected Response:**
  ```json
  {
    "success": false,
    "message": "Aadhaar number must be exactly 12 digits.",
    "remainingAttempts": 1,
    "blocked": false,
    "blockedUntil": null
  }
  ```

---

### Test 3 — Third Failed Verification
- **Method:** `POST`
- **Endpoint:** `/api/auth/advocate/aadhaar/initiate`
- **Body:**
  ```json
  {
    "registrationId": "<registrationId>",
    "aadhaarNumber": "123456789000"
  }
  ```
- Check status:
- **Method:** `POST`
- **Endpoint:** `/api/auth/advocate/aadhaar/verify`
- **Body:**
  ```json
  {
    "registrationId": "<registrationId>",
    "clientId": "mock_fail_id"
  }
  ```
- **Expected Response:**
  ```json
  {
    "success": false,
    "message": "Aadhaar verification failed. Aadhaar verification has been blocked for 24 hours.",
    "remainingAttempts": 0,
    "blocked": true,
    "blockedUntil": "2026-08-21T12:22:00.000Z"
  }
  ```

---

### Test 4 — Fourth Attempt During Block
- Try initiating another verification:
- **Method:** `POST`
- **Endpoint:** `/api/auth/advocate/aadhaar/initiate`
- **Body:**
  ```json
  {
    "registrationId": "<registrationId>",
    "aadhaarNumber": "123456789012"
  }
  ```
- **Expected Response (403 Forbidden):**
  ```json
  {
    "success": false,
    "message": "Aadhaar verification is temporarily blocked. Please try again after 24 hours.",
    "blocked": true,
    "blockedUntil": "2026-08-21T12:22:00.000Z"
  }
  ```
  *(Notice that IDSPay is NOT called and request is rejected instantly).*

---

### Test 5 — Reset/Success After 24 Hours
If you wait 24 hours (or manually change the database `aadhaarBlockedUntil` in Neon to a past date), the block expires:
- **Method:** `POST`
- **Endpoint:** `/api/auth/advocate/aadhaar/initiate`
- **Body:**
  ```json
  {
    "registrationId": "<registrationId>",
    "aadhaarNumber": "123456789012"
  }
  ```
- **Expected Response:**
  ```json
  {
    "success": true,
    "clientId": "mock_success_id",
    "url": "http://localhost:5173/digilocker-mock-success"
  }
  ```
  *(Attempts counter is reset to 0, blockedUntil becomes null, and verification initiates successfully).*

---

## 9. Saved Lawyers Feature

This feature allows authenticated users to save (bookmark) advocates for future reference, view their list of saved advocates, and remove advocates from their saved list.

### Base Endpoint: `/api/saved-lawyers`
*All endpoints below require authentication. Standard cookie session `auth_token` must be present.*

---

### A. Save Lawyer
Allows an authenticated user to save an advocate.
- **Method:** `POST`
- **Endpoint:** `/api/saved-lawyers`
- **Authentication:** Required (Standard Client/User type only)
- **Request Body:**
  ```json
  {
    "advocateId": "uuid-of-advocate"
  }
  ```
- **Response Example (201 Created):**
  ```json
  {
    "success": true,
    "message": "Lawyer saved successfully.",
    "saved": {
      "id": "uuid-of-saved-record",
      "userId": "uuid-of-user",
      "advocateId": "uuid-of-advocate",
      "createdAt": "2026-08-21T16:25:20.000Z"
    }
  }
  ```
- **Error Response Example (400 Bad Request - Already Saved):**
  ```json
  {
    "success": false,
    "message": "Lawyer is already saved"
  }
  ```

---

### B. Get Saved Lawyers
Retrieves all advocates saved by the currently authenticated user.
- **Method:** `GET`
- **Endpoint:** `/api/saved-lawyers`
- **Authentication:** Required (Standard Client/User type only)
- **Response Example (200 OK):**
  ```json
  {
    "success": true,
    "advocates": [
      {
        "id": "uuid-of-advocate",
        "fullName": "Adv. Rajesh Sharma",
        "profilePhotoUrl": "...",
        "gender": "Male",
        "experienceYears": 14,
        "casesHandled": 245,
        "practiceAreas": ["Criminal Law", "Civil Law"],
        "bestPracticeArea": "Criminal Law",
        "courtPractice": ["Delhi High Court"],
        "languagesSpoken": ["English", "Hindi"],
        "state": "Delhi",
        "city": "New Delhi",
        "officeAddress": "Chamber 405...",
        "voiceCallPricePer15Min": 600,
        "videoCallPricePer15Min": 900,
        "offlineVisitingFee": 2500,
        "officeVisitDurationMinutes": 60,
        "averageRating": 4.3,
        "totalReviews": 3,
        "isSaved": true
      }
    ]
  }
  ```

---

### C. Remove Saved Lawyer
Removes an advocate from the authenticated user's saved list.
- **Method:** `DELETE`
- **Endpoint:** `/api/saved-lawyers/:advocateId`
- **Authentication:** Required (Standard Client/User type only)
- **Response Example (200 OK):**
  ```json
  {
    "success": true,
    "message": "Lawyer removed from saved list successfully."
  }
  ```
- **Error Response Example (400 Bad Request - Not Saved):**
  ```json
  {
    "success": false,
    "message": "Saved lawyer not found"
  }
  ```

---

### Postman Testing Steps

#### Test 1 — Save Valid Lawyer
1. Login as standard user (e.g. `client.rahul@example.com`).
2. Make `POST /api/saved-lawyers` request with a valid `advocateId`.
3. Verify status code is `201 Created` and `success` is `true`.

#### Test 2 — Duplicate Save Protection
1. Make the exact same `POST /api/saved-lawyers` request with the same `advocateId`.
2. Verify status code is `400 Bad Request` and `message` is `"Lawyer is already saved"`.

#### Test 3 — Unauthorized Access
1. Make `GET /api/saved-lawyers` without passing the `auth_token` cookie.
2. Verify status code is `401 Unauthorized` (or matches standard auth middleware format).

#### Test 4 — Retrieve Saved Lawyers List
1. Make `GET /api/saved-lawyers` with user session cookie.
2. Verify status code is `200 OK` and the returned `advocates` array contains the saved advocate.

#### Test 5 — User Isolation
1. Login as User A (`client.rahul@example.com`) and save Advocate X.
2. Login as User B (`client.rohit@example.com`) and call `GET /api/saved-lawyers`.
3. Verify that Advocate X is **NOT** present in User B's saved lawyers list.

#### Test 6 — Remove Saved Lawyer
1. Make `DELETE /api/saved-lawyers/<advocateId>` with user session cookie.
2. Verify status code is `200 OK` and `"success": true`.
3. Call `GET /api/saved-lawyers` and verify the list is now empty.
4. Verify that the advocate still exists in the general directory `GET /api/advocates` (the advocate itself was not deleted).

#### Test 7 — Remove Unsaved Lawyer
1. Make `DELETE /api/saved-lawyers/<advocateId>` for a lawyer that is not saved.
2. Verify status code is `400 Bad Request` and `message` is `"Saved lawyer not found"`.

---

## 9. Logout APIs & Client Integration Guide

This section documents the User and Advocate logout APIs, including testing instructions for both Web (Cookie-based) and Mobile/API (Header-based) environments.

### Authentication & Stateless JWT Architecture Note
> [!NOTE]
> The backend session mechanism uses completely stateless JSON Web Tokens (JWT). Because JWT tokens are stateless, **logout cannot physically revoke or invalidate an already-issued token on the server side** (as there is no database storage or token blacklist).
> - **Web Clients:** The server clears the `auth_token` cookie from the browser on logout.
> - **Mobile/API Clients:** The client must delete the stored JWT access token from its local secure storage (e.g., Keychain, SharedPreferences, Expo SecureStore) upon receiving a successful logout response. Subsequent requests with that token will naturally be accepted until it expires, unless deleted locally by the client.

---

### API Specifications

#### User Logout
- **Endpoint:** `POST /api/user/logout` (Alternative: `POST /api/auth/user/logout`)
- **HTTP Method:** `POST`
- **Authentication Required:** Yes (Active User session via Cookie or Bearer Token)
- **Headers:** 
  - Web: None (Cookie is automatically sent by the browser)
  - Mobile: `Authorization: Bearer <ACCESS_TOKEN>`
- **Request Body:** None
- **Success Response (200 OK):**
  ```json
  {
    "success": true,
    "message": "Logged out successfully"
  }
  ```
- **Error Responses:**
  - **401 Unauthorized (Missing/Expired/Invalid Token or Cookie):**
    ```json
    {
      "success": false,
      "message": "Authentication required. Please login."
    }
    ```

#### Advocate Logout
- **Endpoint:** `POST /api/advocate/logout` (Alternative: `POST /api/auth/advocate/logout`)
- **HTTP Method:** `POST`
- **Authentication Required:** Yes (Active Advocate session via Cookie or Bearer Token)
- **Headers:** 
  - Web: None (Cookie is automatically sent by the browser)
  - Mobile: `Authorization: Bearer <ACCESS_TOKEN>`
- **Request Body:** None
- **Success Response (200 OK):**
  ```json
  {
    "success": true,
    "message": "Logged out successfully"
  }
  ```
- **Error Responses:**
  - **401 Unauthorized (Missing/Expired/Invalid Token or Cookie):**
    ```json
    {
      "success": false,
      "message": "Authentication required. Please login."
    }
    ```

---

### Postman Testing Guides

#### 1. Web / Cookie Testing Flow

This test validates standard web browser sessions using HTTP-only cookies.

##### User Flow:
1. **Login:** Send a request to `POST /api/auth/user/login/verify-otp` (or the equivalent OTP login verification endpoint) with valid credentials.
2. **Verify Cookie:** Confirm that the server returns a Set-Cookie header for `auth_token`.
3. **Protected API Access:** Make a `GET /api/auth/me` request. Confirm it succeeds and returns user details.
4. **Logout:** Call `POST /api/user/logout` (or `POST /api/auth/user/logout`).
5. **Verify Cookie Cleared:** Confirm that the response clears the `auth_token` cookie (sets it to expire immediately).
6. **Protected API Check:** Call `GET /api/auth/me` again. Verify that the response returns `401 Unauthorized`.

##### Advocate Flow:
1. **Login:** Send a request to `POST /api/auth/advocate/login` with valid email and password credentials.
2. **Verify Cookie:** Confirm that the server returns a Set-Cookie header for `auth_token`.
3. **Protected API Access:** Make a `GET /api/auth/me` request. Confirm it succeeds and returns advocate details.
4. **Logout:** Call `POST /api/advocate/logout` (or `POST /api/auth/advocate/logout`).
5. **Verify Cookie Cleared:** Confirm that the response clears the `auth_token` cookie.
6. **Protected API Check:** Call `GET /api/auth/me` again. Verify that the response returns `401 Unauthorized`.

---

#### 2. Mobile / Bearer Token Testing Flow

This test validates mobile app sessions using Authorization headers.

##### User Flow:
1. **Login:** Send a request to `POST /api/auth/user/login/verify-otp` (or the equivalent OTP login verification endpoint).
2. **Retrieve Token:** Copy the `"token"` string returned in the JSON response body.
3. **Protected API Access:** Call `GET /api/auth/me`, passing the token in the header:
   ```http
   Authorization: Bearer <ACCESS_TOKEN>
   ```
   Confirm that the response returns the user profile.
4. **Logout:** Send a request to `POST /api/user/logout` (or `POST /api/auth/user/logout`), passing the same Authorization header.
5. **Client Cleanup:** Delete the token from your local storage/testing client variables.
6. **Protected API Check:** Attempt to call `GET /api/auth/me` without headers. Verify that the response returns `401 Unauthorized`.

##### Advocate Flow:
1. **Login:** Send a request to `POST /api/auth/advocate/login` with email and password.
2. **Retrieve Token:** Copy the `"token"` string returned in the JSON response body.
3. **Protected API Access:** Call `GET /api/auth/me` passing the token in the header:
   ```http
   Authorization: Bearer <ACCESS_TOKEN>
   ```
   Confirm that the response returns the advocate profile.
4. **Logout:** Send a request to `POST /api/advocate/logout` (or `POST /api/auth/advocate/logout`), passing the same Authorization header.
5. **Client Cleanup:** Delete the token from your local storage/testing client variables.
6. **Protected API Check:** Attempt to call `GET /api/auth/me` without headers. Verify that the response returns `401 Unauthorized`.

---

### Mobile Developer Integration Reference

#### Web Client
* **Authentication Storage:** Browsers automatically receive, store, and send the HTTP-only `auth_token` cookie.
* **Logout Actions:** Make a `POST` request to the logout API. The backend handles clearing the cookie automatically.

#### Mobile Client
* **Authentication Storage:** Mobile apps must extract the `token` string from the successful login response JSON body, and save it locally in secure storage (Keychain / SharedPreferences / Expo SecureStore).
* **Authenticated Requests:** Send the stored token in the `Authorization` header as a Bearer token:
  ```http
  Authorization: Bearer <your_token>
  ```
* **Logout Actions:** Make a `POST` request to the logout API (with the Authorization header). Upon success, the mobile app **must delete the token from local storage**. Do not rely on browser cookie clearing.

---

## 11. Advocate Aadhaar OTP Verification (Sandbox API)

The legal platform supports two methods for Advocate Aadhaar verification during registration:
1. **DigiLocker/IDSPay** (Existing redirection-based flow)
2. **Aadhaar OTP** (Direct OTP-based flow using Sandbox API)

### 11.1 Method 2: Sandbox Aadhaar OTP Flow Details

This is a direct 2-step verification method:
1. **Generate OTP:** The advocate submits their 12-digit Aadhaar number. The backend calls Sandbox to trigger an OTP sent to the mobile number linked with their Aadhaar. Sandbox returns a `reference_id`.
2. **Verify OTP:** The advocate enters the 6-digit OTP received on their phone. The backend sends the `reference_id` and `otp` to Sandbox. If successful, Aadhaar is marked as verified, and the advocate can proceed to step 4 of registration.

---

### 11.2 API Reference

#### 11.2.1 Generate Aadhaar OTP
* **Endpoint:** `POST /api/auth/advocate/aadhaar/otp/generate`
* **Headers:**
  ```http
  Content-Type: application/json
  ```
* **Request Body:**
  ```json
  {
    "registrationId": "uuid-registration-session-id",
    "aadhaar_number": "123456789012"
  }
  ```
* **Request Validation:**
  * `registrationId` must be a valid UUID.
  * `aadhaar_number` must be exactly 12 digits (no spaces, special characters, or alphabets allowed).
* **Response (Success):**
  ```json
  {
    "success": true,
    "message": "OTP sent successfully",
    "reference_id": "1234567"
  }
  ```
* **Common Errors:**
  * `400 Bad Request`: Invalid Aadhaar format or invalid session ID.
  * `403 Forbidden`: Aadhaar verification temporarily blocked (due to 3 incorrect verification attempts).
  * `502 Bad Gateway`: Sandbox provider connection error.

---

#### 11.2.2 Verify Aadhaar OTP
* **Endpoint:** `POST /api/auth/advocate/aadhaar/otp/verify`
* **Headers:**
  ```http
  Content-Type: application/json
  ```
* **Request Body:**
  ```json
  {
    "registrationId": "uuid-registration-session-id",
    "reference_id": "1234567",
    "otp": "123456"
  }
  ```
* **Request Validation:**
  * `registrationId` must be a valid UUID.
  * `reference_id` must be a non-empty string.
  * `otp` must be exactly 6 numeric digits.
* **Response (Success):**
  ```json
  {
    "success": true,
    "aadhaarVerified": true,
    "message": "Aadhaar verified successfully."
  }
  ```
* **Common Errors:**
  * `400 Bad Request`: Incorrect OTP or reference ID mismatch. Returns `remainingAttempts`, `blocked` (boolean), and `blockedUntil` (timestamp if blocked).
  * `403 Forbidden`: Aadhaar verification temporarily blocked (max attempts reached).

---

### Aadhaar Storage

The application stores the Aadhaar number in its original form (`123456789012`) after successful verification.

Aadhaar must not be exposed in public APIs or application logs unless explicitly authorized by the existing business requirements.

---

### 11.3 Postman Testing Workflow

Use these instructions to test the direct Aadhaar OTP verification via Postman.

#### Setup Postman Environment Variables
Create a Postman Environment and add these variables:
* `BACKEND_URL` - `http://localhost:5000`
* `registrationId` - The UUID received from `POST /api/auth/advocate/register/start` response.
* `reference_id` - Leave blank (will be populated from the OTP generation response).

*(Note: Keep your actual Sandbox API credentials secure in your local backend `.env` file; do not put them in shared collection files or READMEs).*

#### Test Cases

##### Step 1: Start Registration
* **Method & URL:** `POST {{BACKEND_URL}}/api/auth/advocate/register/start`
* **Body:**
  ```json
  {
    "fullName": "Demo Lawyer",
    "email": "demo.lawyer@example.com"
  }
  ```
* Save the returned `registrationId` to your Postman environment.

##### Step 2: Generate OTP (Success & Mock Bypass)
* **Method & URL:** `POST {{BACKEND_URL}}/api/auth/advocate/aadhaar/otp/generate`
* **Body:**
  ```json
  {
    "registrationId": "{{registrationId}}",
    "aadhaar_number": "123456789012"
  }
  ```
  *(Note: `123456789012` is the mock bypass Aadhaar. For a live test, use a real Aadhaar number).*
* **Response:**
  ```json
  {
    "success": true,
    "message": "OTP sent successfully",
    "reference_id": "mock_ref_xxxxxxx"
  }
  ```
* Copy the returned `reference_id` into your Postman environment variable `reference_id`.

##### Step 3: Verify OTP (Incorrect Code)
* **Method & URL:** `POST {{BACKEND_URL}}/api/auth/advocate/aadhaar/otp/verify`
* **Body:**
  ```json
  {
    "registrationId": "{{registrationId}}",
    "reference_id": "{{reference_id}}",
    "otp": "000000"
  }
  ```
* **Response:**
  ```json
  {
    "success": false,
    "message": "Invalid OTP.",
    "remainingAttempts": 2,
    "blocked": false,
    "blockedUntil": null
  }
  ```

##### Step 4: Verify OTP (Correct Code & Success)
* **Method & URL:** `POST {{BACKEND_URL}}/api/auth/advocate/aadhaar/otp/verify`
* **Body:**
  ```json
  {
    "registrationId": "{{registrationId}}",
    "reference_id": "{{reference_id}}",
    "otp": "123456"
  }
  ```
  *(Note: `123456` is the mock bypass OTP for mock reference IDs).*
* **Response:**
  ```json
  {
    "success": true,
    "aadhaarVerified": true,
    "message": "Aadhaar verified successfully."
  }
  ```

##### Step 5: Complete Registration
* Proceed to submit additional profile photos, verify email/phone, and call `POST /api/auth/advocate/profile` to complete registration. The Advocate record in the database will be created with `aadhaarVerificationMethod` saved as `OTP`.


---

## 12. Content Creator & Blog Feature

This feature adds a third role (`CONTENT_CREATOR`) to the application and introduces a public read-only Blog system.

### 12.1 Authentication defaults
- **Role:** `CONTENT_CREATOR`
- **Default Account:**
  - **Email:** `trainee6@techvunex.in`
  - **Password:** `1234`
- **Session:** Uses the same HTTP-only secure cookie `auth_token` or `Authorization: Bearer <token>` header as other roles.

---

### 12.2 API Reference

#### 1. Content Creator Login (REMOVED)
> **REMOVED**: `POST /api/content-creator/login` has been **removed** (returns 404). All back-office authentication is now unified under `POST /api/admin/login` for both Admin and Content Creator staff accounts. See Section 13.4 and Section 25 for details.

#### 2. Create Blog
- **Endpoint:** `POST /api/admin/blogs`
- **Authentication:** `CONTENT_CREATOR` or `ADMIN` role required (`blogs:create` permission).
- **Content-Type:** `multipart/form-data`
- **Form Fields:**
  - `image`: Image file (required, max 5MB, JPEG/PNG/WEBP)
  - `heading`: string (required)
  - `title`: string (required)
  - `date`: string (valid date format, e.g. `2026-08-26`) (required)
  - `writtenBy`: string (required)
  - `content`: string (required)
  - `metaTitle`: string (required, trimmed, max 60 characters)
  - `metaDescription`: string (required, trimmed, max 160 characters)
  - `metaKeywords`: string (optional, trimmed, comma-separated keywords)
- **Response:**
  ```json
  {
    "success": true,
    "message": "Blog created successfully",
    "blog": {
      "id": "blog-uuid",
      "heading": "Legal Awareness",
      "title": "Understanding Bail Laws in India",
      "slug": "understanding-bail-laws-in-india",
      "date": "2026-08-26T00:00:00.000Z",
      "writtenBy": "Techvunex Legal Content Team",
      "content": "Complete blog content...",
      "image": "https://res.cloudinary.com/...",
      "imagePublicId": "...",
      "metaTitle": "Understanding Bail Laws in India | Legal Guide",
      "metaDescription": "Learn about bail laws in India, types of bail, eligibility, and the legal process explained simply.",
      "metaKeywords": [
        "bail laws India",
        "bail process",
        "legal rights",
        "Indian law"
      ],
      "contentCreator": {
        "id": "creator-uuid",
        "name": "Techvunex Legal Content Team",
        "image": "https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=150&auto=format&fit=crop&q=60",
        "bio": "Legal content creator focused on simplifying Indian legal information and making legal knowledge easier to understand."
      },
      "authorId": "content-creator-uuid",
      "published": true,
      "createdAt": "...",
      "updatedAt": "..."
    }
  }
  ```

#### 3. Get All Blogs — PUBLIC (Paginated)
- **Endpoint:** `GET /api/blogs`
- **Query Parameters:**
  - `page`: positive integer (optional, default: `1`)
  - `limit`: positive integer (optional, default: `10`, maximum: `50`)
- **Authentication:** None (Public)
- **Response:**
  ```json
  {
    "success": true,
    "blogs": [
      {
        "id": "blog-uuid",
        "image": "https://res.cloudinary.com/...",
        "heading": "Legal Awareness",
        "title": "Understanding Bail Laws in India",
        "slug": "understanding-bail-laws-in-india",
        "date": "2026-08-26T00:00:00.000Z",
        "writtenBy": "Techvunex Legal Content Team",
        "content": "Complete blog content...",
        "metaTitle": "Understanding Bail Laws in India | Legal Guide",
        "metaDescription": "Learn about bail laws in India, types of bail, eligibility, and the legal process explained simply.",
        "metaKeywords": [
          "bail laws India",
          "bail process",
          "legal rights",
          "Indian law"
        ],
        "contentCreator": {
          "id": "creator-uuid",
          "name": "Techvunex Legal Content Team",
          "image": "https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=150&auto=format&fit=crop&q=60",
          "bio": "Legal content creator focused on simplifying Indian legal information and making legal knowledge easier to understand."
        },
        "createdAt": "...",
        "updatedAt": "..."
      }
    ],
    "pagination": {
      "currentPage": 1,
      "limit": 10,
      "totalBlogs": 15,
      "totalPages": 2,
      "hasNextPage": true,
      "hasPreviousPage": false
    }
  }
  ```

#### 4. Get Single Blog — PUBLIC
- **Endpoint:** `GET /api/blogs/:id` (Accepts either the UUID `id` or the unique URL `slug`)
- **Authentication:** None (Public)
- **Response:**
  ```json
  {
    "success": true,
    "blog": {
      "id": "blog-uuid",
      "image": "https://res.cloudinary.com/...",
      "heading": "Legal Awareness",
      "title": "Understanding Bail Laws in India",
      "slug": "understanding-bail-laws-in-india",
      "date": "2026-08-26T00:00:00.000Z",
      "writtenBy": "Techvunex Legal Content Team",
      "content": "Complete blog content...",
      "metaTitle": "Understanding Bail Laws in India | Legal Guide",
      "metaDescription": "Learn about bail laws in India, types of bail, eligibility, and the legal process explained simply.",
      "metaKeywords": [
        "bail laws India",
        "bail process",
        "legal rights",
        "Indian law"
      ],
      "contentCreator": {
        "id": "creator-uuid",
        "name": "Techvunex Legal Content Team",
        "image": "https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=150&auto=format&fit=crop&q=60",
        "bio": "Legal content creator focused on simplifying Indian legal information and making legal knowledge easier to understand."
      },
      "createdAt": "...",
      "updatedAt": "..."
    }
  }
  ```

#### 5. Update Blog
- **Endpoint:** `PUT /api/admin/blogs/:id`
- **Authentication:** `CONTENT_CREATOR` (Owner only)
- **Content-Type:** `multipart/form-data`
- **Form Fields:**
  - `image`: New image file (optional, max 5MB, JPEG/PNG/WEBP)
  - `heading`: string (optional)
  - `title`: string (optional, regenerates `slug` if modified)
  - `date`: string (optional, valid date format)
  - `writtenBy`: string (optional)
  - `content`: string (optional)
  - `metaTitle`: string (required, trimmed, max 60 characters)
  - `metaDescription`: string (required, trimmed, max 160 characters)
  - `metaKeywords`: string (optional, trimmed, comma-separated keywords)
- **Response:**
  ```json
  {
    "success": true,
    "message": "Blog updated successfully",
    "blog": {
      "id": "blog-uuid",
      "heading": "Legal Awareness",
      "title": "Understanding Bail Laws in India",
      "slug": "understanding-bail-laws-in-india",
      "date": "2026-08-26T00:00:00.000Z",
      "writtenBy": "Techvunex Legal Content Team",
      "content": "Updated blog content...",
      "image": "https://res.cloudinary.com/...",
      "imagePublicId": "...",
      "metaTitle": "Understanding Bail Laws in India | Legal Guide",
      "metaDescription": "Learn about bail laws in India, types of bail, eligibility, and the legal process explained simply.",
      "metaKeywords": [
        "bail laws India",
        "bail process",
        "legal rights",
        "Indian law"
      ],
      "contentCreator": {
        "id": "creator-uuid",
        "name": "Techvunex Legal Content Team",
        "image": "https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=150&auto=format&fit=crop&q=60",
        "bio": "Legal content creator focused on simplifying Indian legal information and making legal knowledge easier to understand."
      },
      "authorId": "content-creator-uuid",
      "published": true,
      "createdAt": "...",
      "updatedAt": "..."
    }
  }
  ```

#### 6. Delete Blog
- **Endpoint:** `DELETE /api/admin/blogs/:id`
- **Authentication:** `CONTENT_CREATOR` (Owner only)
- **Response:**
  ```json
  {
    "success": true,
    "message": "Blog deleted successfully"
  }
  ```

---

### 12.3 Seeding Mock Blogs

The project contains a database seed script to populate exactly 15 legal blog posts. This data is essential to verify pagination and relationship mapping.
To run the seed script:
```bash
node prisma/seed.js
```
*Note: This operation is idempotent. Running it repeatedly cleans up existing mock creator blogs first, ensuring exactly 15 blogs exist in the database.*

### 12.4 Postman Testing Flow (Pagination & Creator Profile)

Follow this structured flow to test the pagination and creator profile integrations:

#### Test 1 — First Page
* **Method & URL:** `GET {{BACKEND_URL}}/api/blogs?page=1&limit=10`
* **Authentication:** None (Public)
* **Verify:** Returns status `200 OK` with 10 blogs. The pagination metadata should be:
  ```json
  "pagination": {
    "currentPage": 1,
    "limit": 10,
    "totalBlogs": 15,
    "totalPages": 2,
    "hasNextPage": true,
    "hasPreviousPage": false
  }
  ```
  Ensure each blog in the response list includes the `contentCreator` nested object with `name`, `image`, and `bio`.

#### Test 2 — Second Page
* **Method & URL:** `GET {{BACKEND_URL}}/api/blogs?page=2&limit=10`
* **Authentication:** None (Public)
* **Verify:** Returns status `200 OK` with 5 blogs. The pagination metadata should be:
  ```json
  "pagination": {
    "currentPage": 2,
    "limit": 10,
    "totalBlogs": 15,
    "totalPages": 2,
    "hasNextPage": false,
    "hasPreviousPage": true
  }
  ```

#### Test 3 — Different Page Size
* **Method & URL:** `GET {{BACKEND_URL}}/api/blogs?page=1&limit=5`
* **Authentication:** None (Public)
* **Verify:** Returns status `200 OK` with 5 blogs, `totalBlogs` = 15, and `totalPages` = 3.

#### Test 4 — Public Access
* **Method & URL:** `GET {{BACKEND_URL}}/api/blogs?page=1&limit=10` without sending any authentication tokens/cookies.
* **Verify:** Works successfully without any authorization issues.

#### Test 5 — Invalid Page Parameter
* **Method & URL:** `GET {{BACKEND_URL}}/api/blogs?page=0&limit=10`
* **Verify:** Returns status `400 Bad Request` with Zod validation error: `"Page must be a positive integer"`.

#### Test 6 — Invalid Limit Parameter
* **Method & URL:** `GET {{BACKEND_URL}}/api/blogs?page=1&limit=0`
* **Verify:** Returns status `400 Bad Request` with Zod validation error: `"Limit must be a positive integer"`.

#### Test 7 — Maximum Limit Policy
* **Method & URL:** `GET {{BACKEND_URL}}/api/blogs?page=1&limit=1000`
* **Verify:** Returns status `400 Bad Request` with validation error: `"Limit cannot exceed 50"`, enforcing a strict client limit policy.

---

### 12.5 Important Note on SEO Ranking

> [!NOTE]
> Pushing SEO metadata fields through this API provides structured content for the frontend to populate HTML page headers (`<title>`, `<meta name="description">`, `<meta name="keywords">`). The backend validates and returns this structured data, but does not guarantee search engine ranking. Search engine ranking depends on content quality, mobile usability, page performance, crawlability, and page experience. Modern search engines generally do not use the `meta keywords` tag as a ranking factor, but they are supported for metadata organization.

---

## 13. ADMIN APIs & Advocate Management

This section documents the Admin authentication system, Content Creator account creation, Advocate status management, and the Lawyer Visibility Rules.

### 13.1 Role Model Overview

The account and role model is structured as follows:
- **Two base account types for app users:** `USER` (client) and `ADVOCATE`.
- **Admin Panel accounts:** the main `ADMIN` (env login) and staff accounts.
- **Staff RBAC roles:** staff accounts get RBAC roles such as `CONTENT_CREATOR`, `LEAD_USER`, or custom roles (see sections 25–26).

---

### 13.2 Admin Credentials & Environment Configuration

The primary System Administrator account authenticates via environment variables configured in `.env`:
* **Email Variable:** `ADMIN_USER_EMAIL` (e.g. `admin@example.com`)
* **Password Variable:** `ADMIN_USER_PASSWORD`
* **Role:** `ADMIN` (unrestricted system bypass for all permissions)

---

### 13.3 Critical Lawyer Visibility Rule

> [!IMPORTANT]
> **Database-Enforced Advocate Visibility**:
> Normal Users can ONLY discover Advocates whose `status` is set to `ACTIVE`.
> When an Admin sets an Advocate's status to `BLOCKED`:
> - The Advocate is strictly excluded from `GET /api/advocates` (Directory / Discovery / Search / Filter).
> - The Advocate is strictly excluded from nearby lawyer searches (`GET /api/advocates?pincode=...` or location-based sorting).
> - Direct profile access via `GET /api/advocates/:id` returns `404 Not Found`.
> - Saved lawyer listings (`GET /api/saved-lawyers`) exclude blocked Advocates.
> 
> When an Admin changes the Advocate's status back to `ACTIVE`, the Advocate becomes discoverable again across all normal user APIs.

---

### 13.4 Admin API Endpoints

> **Advocate Profile Editing & Rejected Queue:** For full documentation on editing advocate profiles (`PATCH /api/admin/advocates/:advocateId/profile`) and viewing rejected profiles (`GET /api/admin/advocates/rejected`), see **Section 27**.

#### 1. Unified Admin & Staff Login
* **Endpoint:** `POST /api/admin/login`
* **Authentication:** Public
* **Description:** Unified back-office login. It first checks if credentials match the primary environment Admin (`ADMIN_USER_EMAIL` and `ADMIN_USER_PASSWORD`). If they match, it signs an admin token. Otherwise, it verifies against active staff records in the database (`ContentCreator` table) via bcrypt password comparison.
* **Request Body:**
  ```json
  {
    "email": "admin@example.com",
    "password": "password"
  }
  ```
* **Response 1 — Primary Admin (200 OK):**
  ```json
  {
    "success": true,
    "message": "Admin login successful",
    "token": "eyJhbGciOiJIUzI1Ni...",
    "admin": {
      "id": "admin",
      "fullName": "System Administrator",
      "email": "admin@example.com",
      "accountType": "ADMIN",
      "roles": ["ADMIN"],
      "permissions": ["*"]
    }
  }
  ```
* **Response 2 — Content Creator Staff (200 OK):**
  ```json
  {
    "success": true,
    "message": "Admin login successful",
    "token": "eyJhbGciOiJIUzI1Ni...",
    "admin": {
      "id": "creator-uuid",
      "fullName": "Staff Writer",
      "email": "creator@example.com",
      "accountType": "CONTENT_CREATOR",
      "roles": ["CONTENT_CREATOR"],
      "permissions": ["blogs:read", "blogs:create", "blogs:update", "blogs:delete", "acts:read", "acts:create", "acts:update", "acts:delete", "act_pdfs:upload", "act_pdfs:delete", "act_pdfs:sync", "ipc:create", "ipc:update", "bns:create", "bns:update", "guides:create", "guides:update", "guides:delete", "updates:create", "updates:update", "updates:delete", "user_rights:create", "user_rights:update", "user_rights:delete"]
    }
  }
  ```
  *(Both set HTTP-only `auth_token` cookie for web clients).*
* **Error Responses:**
  * `400 Bad Request`: `{"success": false, "message": "Validation error..."}`
  * `401 Unauthorized`: `{"success": false, "message": "Invalid email or password."}`

#### 2. Create Content Creator Staff Account
* **Endpoint:** `POST /api/admin/content-creators`
* **Authentication:** `ADMIN` or staff with `content_creators:create` permission (assigning roles requires `roles:manage`)
* **Pointer:** See **Section 26** for complete RBAC staff creation specification and test flow.
* **Request Body:**
  ```json
  {
    "fullName": "Content Creator Name",
    "email": "creator@example.com",
    "password": "Password@123",
    "roleNames": ["CONTENT_CREATOR"]
  }
  ```
  *(Accepts `fullName` or `name`. If `roleNames` and `roleIds` are omitted, defaults automatically to `["CONTENT_CREATOR"]`)*.
* **Response (201 Created):**
  ```json
  {
    "success": true,
    "message": "Staff account created successfully",
    "creator": {
      "id": "creator-uuid",
      "name": "Content Creator Name",
      "fullName": "Content Creator Name",
      "email": "creator@example.com",
      "isActive": true,
      "accountType": "CONTENT_CREATOR",
      "role": "CONTENT_CREATOR",
      "roles": ["CONTENT_CREATOR"],
      "roleDetails": [
        {
          "id": "role-uuid",
          "name": "CONTENT_CREATOR",
          "displayName": "Content Creator"
        }
      ],
      "permissions": ["blogs:read", "blogs:create", "..."],
      "createdAt": "2026-10-12T06:00:00.000Z"
    }
  }
  ```
  *(Returns `400 Bad Request` if email is registered to main admin or another staff member, or if roles are invalid; returns `403 Forbidden` if staff caller lacks `roles:manage`)*.

#### 3. List Content Creator Staff Accounts
* **Endpoint:** `GET /api/admin/content-creators`
* **Authentication:** `ADMIN` or staff with `content_creators:view` permission
* **Pointer:** See **Section 26** for staff details (`GET /api/admin/content-creators/:id`) and role updates (`PUT /api/admin/content-creators/:id/roles`).
* **Response (200 OK):**
  ```json
  {
    "success": true,
    "creators": [
      {
        "id": "creator-uuid",
        "name": "Techvunex Legal Content Team",
        "fullName": "Techvunex Legal Content Team",
        "email": "trainee6@techvunex.in",
        "isActive": true,
        "role": "CONTENT_CREATOR",
        "roles": ["CONTENT_CREATOR"],
        "roleDetails": [
          {
            "id": "role-uuid",
            "name": "CONTENT_CREATOR",
            "displayName": "Content Creator",
            "isActive": true
          }
        ],
        "createdAt": "2026-08-01T00:00:00.000Z"
      }
    ]
  }
  ```

#### 4. List Advocates (Management View)
* **Endpoint:** `GET /api/admin/advocates`
* **Authentication:** `ADMIN` required
* **Description:** Returns both `ACTIVE` and `BLOCKED` Advocates for management. Excludes sensitive auth secrets (password hashes, Aadhaar numbers, tokens).
* **Response (200 OK):**
  ```json
  {
    "success": true,
    "advocates": [
      {
        "id": "advocate-uuid",
        "name": "Adv. Rajesh Sharma",
        "fullName": "Adv. Rajesh Sharma",
        "email": "adv.rajesh@example.com",
        "phone": "9876543210",
        "status": "ACTIVE",
        "lawType": "Criminal Law",
        "barCouncilId": "D/1234/2015",
        "state": "Delhi",
        "city": "New Delhi",
        "pincode": "110001",
        "createdAt": "2026-08-01T00:00:00.000Z"
      }
    ]
  }
  ```

#### 5. Block Advocate
* **Endpoint:** `PATCH /api/admin/advocates/:advocateId/status`
* **Authentication:** `ADMIN` required
* **Request Body:**
  ```json
  {
    "status": "BLOCKED"
  }
  ```
* **Response (200 OK):**
  ```json
  {
    "success": true,
    "message": "Advocate status updated successfully",
    "data": {
      "id": "advocate-uuid",
      "status": "BLOCKED"
    }
  }
  ```

#### 6. Activate Advocate
* **Endpoint:** `PATCH /api/admin/advocates/:advocateId/status`
* **Authentication:** `ADMIN` required
* **Request Body:**
  ```json
  {
    "status": "ACTIVE"
  }
  ```
* **Response (200 OK):**
  ```json
  {
    "success": true,
    "message": "Advocate status updated successfully",
    "data": {
      "id": "advocate-uuid",
      "status": "ACTIVE"
    }
  }
  ```

---

## 14. ADVOCATE PROFILE APPROVAL WORKFLOW

> **Admin Profile Corrections & Rejected Queue:** The admin panel supports direct profile corrections on pending, rejected, or approved profiles (`PATCH /api/admin/advocates/:advocateId/profile`) and dedicated rejected queue inspection (`GET /api/admin/advocates/rejected`). See **Section 27** for the complete Postman workflow and field specifications.

This section documents the Advocate profile approval flow introduced between registration/profile completion and public visibility/booking.

### 14.1 Status & Visibility Rules Matrix

```text
PENDING
→ Profile submitted, waiting for Admin approval
→ Not publicly visible
→ Not available for booking/connection (GET /api/advocates & GET /api/advocates/:id return 404/hidden)

APPROVED + ACTIVE
→ Publicly visible
→ Available for booking/connection
→ Can appear in lawyer search, nearby lawyers, pincode search

APPROVED + BLOCKED
→ Not publicly visible
→ Not available for booking/connection

REJECTED
→ Not publicly visible
→ Not available for booking/connection
→ Can be resubmitted after profile update/correction (returns status to PENDING)
```

**Critical Business Rule**:
```text
┌─────────────────────────────────────────┐
│ approvalStatus = APPROVED               │
│                 AND                     │
│ accountStatus = ACTIVE                  │
└─────────────────────────────────────────┘
                    ↓
          Visible + Available
```

---

### 14.2 Approval Workflow Endpoints

#### 1. Advocate Submit Profile for Approval
* **Endpoint:** `POST /api/advocates/profile/submit-for-approval` (alias: `POST /api/advocate/profile/submit-for-approval`)
* **Authentication:** `ADVOCATE` required (`requireAuth`, `requireRole('ADVOCATE')`)
* **Validation:** Advocate ID comes from authenticated token. Validates required profile fields (`fullName`, `phone`, `barCouncilId`, `profilePhotoUrl`, `practiceAreas`/`bestPracticeArea`, `experienceYears`, `about`, `city`, `state`, `pincode`, `emailVerified`, `phoneVerified`).
* **Response (200 OK):**
  ```json
  {
    "success": true,
    "message": "Your profile has been submitted for admin approval"
  }
  ```
* **Incomplete Profile Response (400 Bad Request):**
  ```json
  {
    "success": false,
    "message": "Please complete your Advocate profile before submitting it for approval"
  }
  ```

#### 2. Admin View Pending Advocates Queue
* **Endpoint:** `GET /api/admin/advocates/pending`

#### 2b. Admin View Rejected Advocates Queue
* **Endpoint:** `GET /api/admin/advocates/rejected`
* **Authentication:** `ADMIN` or staff with `advocates:view`
* **Description:** Lists all rejected advocate profiles with rejection reason, rejection date, and submitted timestamp. See Section 27 for full parameters.

#### 2c. Admin Edit Advocate Profile Data
* **Endpoint:** `PATCH /api/admin/advocates/:advocateId/profile`
* **Authentication:** `ADMIN` or staff with `advocates:edit`
* **Description:** Allows admin to correct profile data (experience, practice areas, bio, name, bar council ID) without altering approval status. See Section 27 for full parameters.
* **Authentication:** `ADMIN` required (`requireAuth`, `requireRole('ADMIN')`)
* **Response (200 OK):**
  ```json
  {
    "success": true,
    "data": [
      {
        "id": "advocate-uuid",
        "name": "Rahul Sharma",
        "email": "rahul@example.com",
        "barId": "BAR12345",
        "profileImage": "https://example.com/photo.jpg",
        "lawType": "Criminal Law",
        "experience": 8,
        "city": "Delhi",
        "profileCompleted": true,
        "approvalStatus": "PENDING"
      }
    ]
  }
  ```

#### 3. Admin Review Advocate Profile
* **Endpoint:** `GET /api/admin/advocates/:advocateId`
* **Authentication:** `ADMIN` required
* **Response (200 OK):**
  ```json
  {
    "success": true,
    "data": {
      "id": "advocate-uuid",
      "fullName": "Rahul Sharma",
      "email": "rahul@example.com",
      "phone": "9876543210",
      "barCouncilId": "BAR12345",
      "profilePhotoUrl": "https://example.com/photo.jpg",
      "approvalStatus": "PENDING",
      "status": "ACTIVE"
    }
  }
  ```

#### 4. Admin Approve Advocate
* **Endpoint:** `PATCH /api/admin/advocates/:advocateId/approve`
* **Authentication:** `ADMIN` required
* **Response (200 OK):**
  ```json
  {
    "success": true,
    "message": "Advocate profile approved successfully",
    "data": {
      "id": "advocate-uuid",
      "approvalStatus": "APPROVED",
      "status": "ACTIVE",
      "accountStatus": "ACTIVE"
    }
  }
  ```

#### 5. Admin Reject Advocate
* **Endpoint:** `PATCH /api/admin/advocates/:advocateId/reject`
* **Authentication:** `ADMIN` required
* **Request Body:**
  ```json
  {
    "reason": "BAR ID verification information is incomplete"
  }
  ```
* **Response (200 OK):**
  ```json
  {
    "success": true,
    "message": "Advocate profile rejected",
    "data": {
      "id": "advocate-uuid",
      "approvalStatus": "REJECTED",
      "accountStatus": "ACTIVE",
      "rejectionReason": "BAR ID verification information is incomplete"
    }
  }
  ```

---

### 14.3 Complete Postman Step-by-Step Testing Guide

#### Test 1 — Register Advocate
1. Call registration API to register a new Advocate.
2. Verify initial state in DB: `approvalStatus = PENDING`.

#### Test 2 — Login Advocate
1. Call `POST /api/auth/advocate/login/email-password` with advocate credentials.
2. Store the returned `token`. Verify Advocate authenticates cleanly.

#### Test 3 — Complete Profile
1. Call `PATCH /api/advocate/profile` with `Authorization: Bearer <advocate_token>`.
2. Fill all required profile fields (`experienceYears`, `practiceAreas`, `bestPracticeArea`, `about`, `courtPractice`, address).
3. Upload profile photo via `POST /api/advocate/profile/photo`.

#### Test 4 — Submit Profile for Approval
1. Call `POST /api/advocates/profile/submit-for-approval` with `Authorization: Bearer <advocate_token>`.
2. Verify response:
   ```json
   {
     "success": true,
     "message": "Your profile has been submitted for admin approval"
   }
   ```

#### Test 5 — Normal User Searches Lawyers
1. Login as Normal User.
2. Call `GET /api/advocates?search=<Advocate_Name>`.
3. Verify the pending Advocate does **NOT** appear in search results.

#### Test 6 — Normal User Fetches Pending Advocate
1. Call `GET /api/advocates/:advocateId` for the pending Advocate.
2. Verify response is `404 Not Found`.

#### Test 7 — Admin Views Pending Advocates
1. Login as Admin (`POST /api/admin/login`). Store `admin_token`.
2. Call `GET /api/admin/advocates/pending` with `Authorization: Bearer <admin_token>`.
3. Verify the submitted Advocate appears in `data` list with `approvalStatus = "PENDING"`.

#### Test 8 — Admin Reviews Profile
1. Call `GET /api/admin/advocates/:advocateId` with `Authorization: Bearer <admin_token>`.
2. Verify complete advocate profile details are returned for Admin review without exposing passwords/tokens.

#### Test 9 — Admin Approves Advocate
1. Call `PATCH /api/admin/advocates/:advocateId/approve` with `Authorization: Bearer <admin_token>`.
2. Verify response: `approvalStatus = "APPROVED"` and `accountStatus = "ACTIVE"`.

#### Test 10 — Normal User Searches Again
1. As Normal User, call `GET /api/advocates?search=<Advocate_Name>`.
2. Verify the approved Advocate now appears in the lawyer search results.

#### Test 11 — Normal User Fetches Profile
1. Call `GET /api/advocates/:advocateId`.
2. Verify profile returns `200 OK` with `likeCount`, `isLiked`, and `team` fields included.


#### Test 13 — Admin Rejects Advocate
1. Register another Advocate and submit their profile for approval.
2. As Admin, call `PATCH /api/admin/advocates/:advocateId/reject` with body `{"reason": "BAR ID verification information is incomplete"}`.
3. Verify response: `approvalStatus = "REJECTED"` and `rejectionReason` is populated.

#### Test 14 — Rejected Advocate Hidden
1. As Normal User, search lawyers (`GET /api/advocates`), fetch profile (`GET /api/advocates/:id`), and attempt booking.
2. Verify rejected Advocate returns 404 / is hidden and unavailable.

#### Test 15 — Re-submit Rejected Profile
1. Login as the rejected Advocate.
2. Update profile details and call `POST /api/advocates/profile/submit-for-approval`.
3. Verify `approvalStatus = "PENDING"` and old rejection reason is cleared.
4. Verify Advocate remains hidden from Normal Users until Admin approves again.

#### Test 16 — Admin Blocks Approved Advocate
1. As Admin, call `PATCH /api/admin/advocates/:advocateId/status` with `{"status": "BLOCKED"}` on an approved Advocate.
2. Verify state: `approvalStatus = "APPROVED"`, `accountStatus = "BLOCKED"`.
3. Verify Normal Users can no longer see, book, or connect with the Advocate.

#### Test 17 — Admin Activates Advocate
1. As Admin, call `PATCH /api/admin/advocates/:advocateId/status` with `{"status": "ACTIVE"}`.
2. Verify state: `approvalStatus = "APPROVED"`, `accountStatus = "ACTIVE"`.
3. Verify Advocate becomes publicly visible and bookable again.
    "message": "Advocate status updated successfully",
    "data": {
      "id": "advocate-uuid",
      "status": "ACTIVE"
    }
  }
  ```

---

### 13.5 Postman & Role Authorization Matrix

| Endpoint | Unauthenticated | Normal User | Advocate | Content Creator | Admin |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `POST /api/admin/login` | ✅ 200 | ✅ 200 | ✅ 200 | ✅ 200 | ✅ 200 |
| `POST /api/admin/content-creators` | ❌ 401 | ❌ 403 | ❌ 403 | ❌ 403 | ✅ 201 |
| `GET /api/admin/content-creators` | ❌ 401 | ❌ 403 | ❌ 403 | ❌ 403 | ✅ 200 |
| `GET /api/admin/advocates` | ❌ 401 | ❌ 403 | ❌ 403 | ❌ 403 | ✅ 200 |
| `PATCH /api/admin/advocates/:id/status` | ❌ 401 | ❌ 403 | ❌ 403 | ❌ 403 | ✅ 200 |

---


## 15. ADVOCATE LIKE FEATURE

A logged-in Normal User can like an Advocate once and can later unlike the Advocate. Each User can have only one like per Advocate, enforced at the database level.

### Overview & Rules
* **Target:** Applies strictly to **Advocates/Lawyers**. (No likes or comments are added to Blogs).
* **Combination:** Each like record represents `User + Advocate`.
* **Database Constraint:** `@@unique([userId, advocateId])` prevents duplicate like records.
* **Role Authorization:** Only users with `AccountType = USER` (`req.user.type === 'user'`) can create or remove likes.
* **ACTIVE/BLOCKED Behavior:**
  * Only `ACTIVE` Advocates can receive new likes from Normal Users. Attempting to like a `BLOCKED` Advocate returns `400 Bad Request` (`This lawyer is currently unavailable.`).
  * Existing likes are preserved when an Advocate is blocked by Admin, but blocked Advocates are excluded from public discovery and `GET /api/user/liked-advocates`.
  * If the Advocate is later unblocked (`ACTIVE`), historical likes become available again.

---

### 15.1 Like Advocate API
* **Method:** `POST`
* **Endpoint:** `/api/advocates/:advocateId/like`
* **Authentication:** `USER` required (`requireAuth`, `requireRole('USER')`)
* **Request Body:** None required (`userId` is automatically extracted from JWT/session token).
* **Response (200 OK):**
  ```json
  {
    "success": true,
    "message": "Advocate liked successfully",
    "data": {
      "advocateId": "advocate-uuid",
      "liked": true,
      "likeCount": 26
    }
  }
  ```
* **Duplicate Like Response (409 Conflict):**
  ```json
  {
    "success": false,
    "message": "You have already liked this advocate."
  }
  ```
* **Blocked Advocate Response (400 Bad Request):**
  ```json
  {
    "success": false,
    "message": "This lawyer is currently unavailable."
  }
  ```

---

### 15.2 Unlike Advocate API
* **Method:** `DELETE`
* **Endpoint:** `/api/advocates/:advocateId/like`
* **Authentication:** `USER` required (`requireAuth`, `requireRole('USER')`)
* **Response (200 OK):**
  ```json
  {
    "success": true,
    "message": "Advocate unliked successfully",
    "data": {
      "advocateId": "advocate-uuid",
      "liked": false,
      "likeCount": 25
    }
  }
  ```
* **Not Liked Response (404 Not Found):**
  ```json
  {
    "success": false,
    "message": "You have not liked this advocate."
  }
  ```

---

### 15.3 Get User's Liked Advocates API
* **Method:** `GET`
* **Endpoint:** `/api/user/liked-advocates`
* **Authentication:** `USER` required (`requireAuth`, `requireRole('USER')`)
* **Description:** Returns only `ACTIVE` Advocates liked by the currently authenticated User.
* **Response (200 OK):**
  ```json
  {
    "success": true,
    "data": [
      {
        "id": "advocate-uuid",
        "name": "Advocate Name",
        "fullName": "Advocate Name",
        "profilePhotoUrl": "https://res.cloudinary.com/...",
        "gender": "Male",
        "experienceYears": 12,
        "casesHandled": 150,
        "practiceAreas": ["Criminal Law", "Civil Law"],
        "topCourtPractised": "Delhi High Court",
        "bestPracticeArea": "Criminal Law",
        "about": "Experienced High Court litigation advocate...",
        "courtPractice": ["Delhi High Court", "Supreme Court"],
        "languagesSpoken": ["English", "Hindi"],
        "state": "Delhi",
        "city": "New Delhi",
        "officeAddress": "Chamber 402, High Court",
        "voiceCallPricePer15Min": 450,
        "videoCallPricePer15Min": 750,
        "offlineVisitingFee": 1500,
        "officeVisitDurationMinutes": 60,
        "averageRating": 4.8,
        "totalReviews": 25,
        "status": "ACTIVE",
        "likeCount": 26,
        "isLiked": true
      }
    ]
  }
  ```

---

### 15.4 Advocate Discovery & Profile Integration
All Advocate listing and public profile endpoints (`GET /api/advocates`, `GET /api/advocates/:id`, `GET /api/lawyers/:id`) return the latest database state including:
* `likeCount`: Total number of Users who currently like this Advocate (computed via database relation count).
* `isLiked`: `true` if the requesting client is an authenticated `USER` who has liked the Advocate; `false` for unauthenticated requests or users who have not liked the Advocate.
* `team`: Contains confirmed, active mutual Team Mates of the Advocate (`[ { id, name, barId, profileImage, lawType, city, state, status } ]`). PENDING requests and BLOCKED team members are automatically excluded.

---

### 15.5 Complete Postman Testing Flow

1. **Login as Normal User (User A)**
   - Login using the existing Normal User login API. Save access token / session.
2. **Fetch Advocate Profile**
   - Call `GET /api/advocates/:advocateId` or `GET /api/lawyers/:advocateId`.
   - Verify the response contains `likeCount`, `isLiked`, `team`, and all existing Advocate fields.
3. **Like Advocate**
   - Call `POST /api/advocates/:advocateId/like` as User A.
   - Then fetch `GET /api/advocates/:advocateId` → Verify `isLiked: true` and `likeCount` has increased by 1.
4. **Unlike Advocate**
   - Call `DELETE /api/advocates/:advocateId/like` as User A.
   - Then fetch `GET /api/advocates/:advocateId` → Verify `isLiked: false` and `likeCount` has decreased.
5. **Create Team Mate**
   - Login as Advocate A.
   - Search Advocate B by Name or BAR ID (`GET /api/advocates/search?query=...`).
   - Send Team Request (`POST /api/advocates/:advocateId/team-request`).
   - Complete OTP verification (`POST /api/advocates/team-request/:requestId/verify`).
6. **Fetch Advocate Profile After Team Connection**
   - As a Normal User, call `GET /api/advocates/:advocateAId` (or `GET /api/lawyers/:advocateAId`).
   - Verify `team` array contains Advocate B.
7. **Verify Pending Team Requests Are Hidden**
   - Create a new Team Request from Advocate A to Advocate C, but do NOT complete OTP verification.
   - Fetch Advocate A's profile as a Normal User → Verify pending Advocate C does NOT appear in `team`.
8. **Verify Blocked Team Member Rule**
   - Admin changes a team member's status to `BLOCKED`.
   - Fetch Advocate profile as a Normal User → Verify the blocked Advocate is excluded from `team`.
9. **Verify Multiple Users' Likes**
   - Login as User B and like the same Advocate.
   - Fetch profile as User B → Verify `isLiked: true` and `likeCount` reflects both likes.
   - Switch back to User A → Verify `isLiked` is calculated per authenticated User, not globally stored.

---

### 15.6 Final Advocate Like Permission Matrix

| Feature | User | Advocate | Content Creator | Admin |
| :--- | :---: | :---: | :---: | :---: |
| Like Advocate | ✅ | ❌ | ❌ | ❌ |
| Unlike Advocate | ✅ | ❌ | ❌ | ❌ |
| View Advocate Like Count | ✅ | ✅ | ✅ | ✅ |
| View Own Liked Advocates | ✅ | ❌ | ❌ | ❌ |
| Manage Advocate Likes | ❌ | ❌ | ❌ | ❌ |
| Block / Activate Advocate | ❌ | ❌ | ❌ | ✅ |

---

## 16. ADVOCATE TEAM MATE FEATURE

An authenticated **ADVOCATE** (Advocate A) can search for another advocate (Advocate B) using their **Name or BAR ID**, view their profile, send a team member request, and verify it via a 6-digit OTP sent to Advocate B's registered mobile number. Once verified, a mutual team mate relationship is established.

### Overview & Security Rules
* **Role Authorization:** `ADVOCATE` only (`requireAuth`, `requireRole('ADVOCATE')`). Normal Users, Content Creators, and Admins cannot initiate or verify team requests.
* **Name or BAR ID Search:** Case-insensitive search on `fullName` or `barCouncilId`. Exposes only safe public profile data. Supports partial name searches and pagination.
* **Self-Exclusion & Self-Add Protection:** An advocate cannot find themselves in search results or send a team request to themselves (`400 Bad Request`).
* **ACTIVE/BLOCKED Enforcement:** Target advocate must exist and have status `ACTIVE` (`isActive: true`). Rejects requests to `BLOCKED` advocates (`403 Forbidden`).
* **OTP Delivery:** 6-digit cryptographically secure OTP is hashed with `bcrypt` and sent to **Advocate B's registered mobile number** via SMS. Valid for 5 minutes.
* **OTP Verification:** Only the requesting Advocate (Advocate A) can submit the OTP to complete the team connection. Limited to 5 attempts.
* **Mutual Team Relationship:** Once verified, a single canonical DB record `(min(A,B), max(A,B))` establishes a mutual relationship (`A ↔ B`) visible in both advocates' team lists.

---

### 16.1 Search Advocate by Name or BAR ID
* **Method:** `GET`
* **Endpoint:** `/api/advocates/search?query=<name-or-bar-id>&page=1&limit=10`
* **Authentication:** `ADVOCATE` required (`requireAuth`, `requireRole('ADVOCATE')`)
* **Query Parameters:**
  * `query` (string, required): Matches either Advocate's full name (partial, case-insensitive) or BAR ID (exact, case-insensitive). Max length 100 chars.
  * `page` (integer, optional, default: 1): Page number for pagination.
  * `limit` (integer, optional, default: 10, max: 50): Number of results per page.
* **Example Requests:**
  * Search by BAR ID: `GET /api/advocates/search?query=BAR12345`
  * Search by Partial Name: `GET /api/advocates/search?query=Rahul&page=1&limit=10`
  * Search by Full Name: `GET /api/advocates/search?query=Rahul%20Sharma`
* **Response (200 OK):**
  ```json
  {
    "success": true,
    "data": [
      {
        "id": "advocate-b-uuid",
        "name": "Rahul Sharma",
        "fullName": "Rahul Sharma",
        "barId": "BAR12345",
        "barCouncilId": "BAR12345",
        "profileImage": "https://res.cloudinary.com/...",
        "profilePhotoUrl": "https://res.cloudinary.com/...",
        "lawType": "Criminal Law",
        "bestPracticeArea": "Criminal Law",
        "city": "New Delhi",
        "state": "Delhi",
        "pincode": "110001",
        "status": "ACTIVE",
        "experienceYears": 8
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 10,
      "total": 1,
      "totalPages": 1
    }
  }
  ```
* **Validation Error (400 Bad Request):**
  ```json
  {
    "success": false,
    "message": "Search query parameter is required."
  }
  ```

---

### 16.2 Send Team Request / Initiate OTP
* **Method:** `POST`
* **Endpoint:** `/api/advocates/:advocateId/team-request`
* **Authentication:** `ADVOCATE` required with **Admin Approved Profile** (`requireAuth`, `requireRole('ADVOCATE')`, `requireApprovedAdvocate`)
* **Path Parameters:** `advocateId` (ID of Target Advocate B)
* **Response (200 OK):**
  ```json
  {
    "success": true,
    "message": "Team request initiated successfully. OTP sent to Advocate's registered mobile number.",
    "data": {
      "requestId": "team-request-uuid",
      "targetAdvocateId": "advocate-b-uuid",
      "maskedPhone": "******2222",
      "expiresInMinutes": 5
    }
  }
  ```
* **Error Responses:**
  * **Pending Admin Approval (403 Forbidden):** `{"success": false, "message": "Your advocate profile must be approved by admin before you can send team requests."}`
  * **Rejected Admin Approval (403 Forbidden):** `{"success": false, "message": "Your advocate profile has not been approved by admin. You cannot send team requests."}`
  * **Self-Add (400 Bad Request):** `{"success": false, "message": "You cannot add yourself as a team mate"}`
  * **Blocked Advocate (403 Forbidden):** `{"success": false, "message": "Target advocate is currently unavailable or blocked."}`
  * **Already Team Mates (409 Conflict):** `{"success": false, "message": "Advocate is already in your team."}`
  * **Duplicate Pending Request (409 Conflict):** `{"success": false, "message": "A pending team request already exists for this advocate."}`

---

### 16.3 Verify Team Request OTP
* **Method:** `POST`
* **Endpoint:** `/api/advocates/team-request/:requestId/verify`
* **Authentication:** `ADVOCATE` required (Must be the requesting Advocate A)
* **Path Parameters:** `requestId`
* **Request Body:**
  ```json
  {
    "otp": "123456"
  }
  ```
* **Response (200 OK):**
  ```json
  {
    "success": true,
    "message": "Advocate successfully added as your team mate",
    "data": {
      "requestId": "team-request-uuid",
      "teamMateId": "advocate-b-uuid",
      "verified": true
    }
  }
  ```
* **Error Responses:**
  * **Invalid OTP (400 Bad Request):** `{"success": false, "message": "Invalid OTP"}`
  * **Expired OTP (400 Bad Request):** `{"success": false, "message": "OTP has expired"}`
  * **Unauthorized Verifier (403 Forbidden):** `{"success": false, "message": "Access forbidden. You are not the requester of this team request."}`

---

### 16.4 View Advocate Team Mates
* **Method:** `GET`
* **Endpoint:** `/api/advocates/team-mates`
* **Authentication:** `ADVOCATE` required (`requireAuth`, `requireRole('ADVOCATE')`)
* **Response (200 OK):**
  ```json
  {
    "success": true,
    "teamMates": [
      {
        "id": "advocate-b-uuid",
        "name": "Rahul Sharma",
        "fullName": "Rahul Sharma",
        "barId": "BAR12345",
        "barCouncilId": "BAR12345",
        "profileImage": "https://res.cloudinary.com/...",
        "profilePhotoUrl": "https://res.cloudinary.com/...",
        "experience": 8,
        "lawType": "Criminal Law",
        "bestPracticeArea": "Criminal Law",
        "city": "New Delhi",
        "state": "Delhi",
        "pincode": "110001",
        "status": "ACTIVE"
      }
    ]
  }
  ```
* **Key Fields:**
  * `barId` → Advocate's Bar ID (populated from `barCouncilId`)
  * `barCouncilId` → Advocate's Bar Council ID
  * `experience` → Advocate's experience from the Advocate profile (in years)


---

### 16.5 Remove Team Mate
* **Method:** `DELETE`
* **Endpoint:** `/api/advocates/team-mates/:advocateId`
* **Authentication:** `ADVOCATE` required (`requireAuth`, `requireRole('ADVOCATE')`)
* **Path Parameters:** `advocateId` (ID of the team mate to remove)
* **Response (200 OK):**
  ```json
  {
    "success": true,
    "message": "Team mate removed successfully."
  }
  ```
* **Not Found Response (404 Not Found):**
  ```json
  {
    "success": false,
    "message": "Team mate relationship not found."
  }
  ```

---

### 16.6 Complete Postman Testing Flow

```text
1. Login Advocate A
   - Call Advocate login endpoint to obtain access token for Advocate A.

2. Search by BAR ID
   - Call: GET /api/advocates/search?query=BAR12345
   - Verify Advocate B is returned in data array.

3. Search by Name
   - Call: GET /api/advocates/search?query=Rahul
   - Verify matching Advocates are returned with pagination meta.

4. Search Full Name
   - Call: GET /api/advocates/search?query=Rahul%20Sharma
   - Verify correct Advocate is returned.

5. Search Case Insensitivity
   - Test queries: rahul, Rahul, RAHUL
   - Verify output is consistent across letter cases.

6. Search Own Name/BAR ID
   - Search Advocate A's own Name or BAR ID.
   - Verify Advocate A is excluded from results / cannot send team request to self.

7. Select Advocate B
   - Obtain advocateId for Advocate B from search results.

8. Send Team Request
   - Call: POST /api/advocates/:advocateId/team-request
   - Verify OTP generated, sent to Advocate B's registered mobile, requestId returned. OTP itself NOT returned.

9. Verify OTP
   - Call: POST /api/advocates/team-request/:requestId/verify
   - Body: { "otp": "123456" }
   - Verify team relationship created.

10. Get Team Mates
    - Call: GET /api/advocates/team-mates
    - Verify Advocate B appears in Advocate A's team list.

11. Duplicate Team Request
    - Try sending another team request to Advocate B.
    - Verify 409 Conflict returned.

12. Search BLOCKED Advocate
    - Admin sets Advocate status to BLOCKED.
    - Verify BLOCKED advocate is excluded from team search results / request rejected (403 Forbidden).

13. Unauthorized User
    - Login as Normal User and attempt: GET /api/advocates/search?query=Rahul
    - Verify 403 Forbidden returned.

14. Unauthenticated Request
    - Call: GET /api/advocates/search?query=Rahul without token.
    - Verify 401 Unauthorized returned.
```

---

### 16.7 Permission Matrix

| Action | Unauthenticated | Normal User | Unapproved Advocate (Pending/Rejected) | Approved Advocate | Admin |
| :--- | :---: | :---: | :---: | :---: | :---: |
| Search Advocate by Name/BAR ID | ❌ | ❌ | ✅ | ✅ | ❌ |
| View Advocate Profile | According to existing rules | According to existing rules | ✅ | ✅ | ✅ |
| Send Team Request | ❌ | ❌ | ❌ | ✅ | ❌ |
| Verify Team OTP | ❌ | ❌ | ❌ (for new requests) | ✅ | ❌ |
| View Own Team Mates | ❌ | ❌ | ✅ | ✅ | ❌ |
| Remove Team Mate | ❌ | ❌ | ✅ | ✅ | ❌ |

---

### 16.8 Advocate Team Request — Admin Approval Requirement

#### Team Request Approval Rule
An Advocate must have an **Admin-approved profile** (`approvalStatus = APPROVED`) before they can send a team request to another Advocate.

Registration alone does not grant permission to send team requests.

The following Advocates cannot send new team requests:
* **Pending Approval** (`approvalStatus = PENDING`)
* **Rejected** (`approvalStatus = REJECTED`)
* **Blocked/Inactive** (`status = BLOCKED` or `isActive = false`)

```text
REGISTERED ADVOCATE
        │
        ▼
COMPLETE PROFILE
        │
        ▼
ADMIN REVIEW
        │
   ┌────┴────┐
   │         │
REJECTED   APPROVED
   │         │
   ▼         ▼
Cannot     Can send
send       team request
team          │
request       ▼
           Existing
           OTP flow
```

#### Postman Testing — Approval Requirement

##### 1. Postman Test — Pending Advocate
* **Pre-condition:** Login as a registered Advocate whose profile status is `approvalStatus = PENDING`.
* **Call:** `POST /api/advocates/:advocateId/team-request`
* **Expected Response (HTTP 403 Forbidden):**
  ```json
  {
    "success": false,
    "message": "Your advocate profile must be approved by admin before you can send team requests."
  }
  ```
* **Verification:** OTP is **NOT** generated, SMS is **NOT** sent, and no pending team request record is created in the database.

##### 2. Postman Test — Approved Advocate
* **Pre-condition:** Login as an Advocate whose profile has been approved by Admin (`approvalStatus = APPROVED`).
* **Call:** `POST /api/advocates/:advocateId/team-request`
* **Expected Response (HTTP 200 OK):**
  ```json
  {
    "success": true,
    "message": "Team request initiated successfully. OTP sent to Advocate's registered mobile number.",
    "data": {
      "requestId": "team-request-uuid",
      "targetAdvocateId": "advocate-b-uuid",
      "maskedPhone": "******2222",
      "expiresInMinutes": 5
    }
  }
  ```
* **Verification:** Existing OTP flow continues normally.

##### 3. Postman Test — Rejected Advocate
* **Pre-condition:** Login as an Advocate whose profile has been rejected (`approvalStatus = REJECTED`).
* **Call:** `POST /api/advocates/:advocateId/team-request`
* **Expected Response (HTTP 403 Forbidden):**
  ```json
  {
    "success": false,
    "message": "Your advocate profile has not been approved by admin. You cannot send team requests."
  }
  ```

##### 4. Postman Test — Unauthenticated Request
* **Call:** `POST /api/advocates/:advocateId/team-request` without auth header/cookie.
* **Expected Response (HTTP 401 Unauthorized):**
  ```json
  {
    "success": false,
    "message": "Authentication required. Please login."
  }
  ```

##### 5. Postman Test — Direct API Bypass Attempt
* **Scenario:** An unapproved advocate uses Postman / cURL to directly call `POST /api/advocates/:advocateId/team-request`, bypassing any frontend button restriction.
* **Expected Result (HTTP 403 Forbidden):** Request is rejected server-side before any business logic executes.



---

## 17. Demo Advocate Credentials & Testing Guide

> [!WARNING]
> **DEVELOPMENT / DEMO ONLY**
> The following credentials and pre-seeded advocate accounts are intended strictly for local development and feature testing.

### Demo Advocate Credentials

| Advocate | Name | Email | Password | BAR ID | Phone | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Demo Advocate 1** | Arjun Sharma | `demoadvocate1@gmail.com` | `123456789` | `DEMO-BAR-1001` | `9999901001` | `ACTIVE` |
| **Demo Advocate 2** | Priya Verma | `demoadvocate2@gmail.com` | `123456789` | `DEMO-BAR-1002` | `9999901002` | `ACTIVE` |

---

### Seeding the Demo Data

To populate or reset these demo advocate accounts in your local database, run:

```bash
npm run seed
# or
npx prisma db seed
```

Seeding is **idempotent** and safe to run multiple times without creating duplicate records.

---

### Testing Workflows

#### 1. Advocate Login Testing

##### Login as Demo Advocate 1
```http
POST /api/auth/advocate/login
Content-Type: application/json

{
  "email": "demoadvocate1@gmail.com",
  "password": "123456789"
}
```

##### Login as Demo Advocate 2
```http
POST /api/auth/advocate/login
Content-Type: application/json

{
  "email": "demoadvocate2@gmail.com",
  "password": "123456789"
}
```

---

#### 2. Advocate Search Testing (Advocate-Only)

> **Note:** Requires an active `ADVOCATE` session token.

##### Search by Name (Arjun / Priya)
```http
GET /api/advocates/search?query=Arjun
Authorization: Bearer <advocate_jwt_token>
```
```http
GET /api/advocates/search?query=Priya
Authorization: Bearer <advocate_jwt_token>
```

##### Search by BAR ID
```http
GET /api/advocates/search?query=DEMO-BAR-1001
Authorization: Bearer <advocate_jwt_token>
```
```http
GET /api/advocates/search?query=DEMO-BAR-1002
Authorization: Bearer <advocate_jwt_token>
```

---

#### 3. Team Mate Feature Testing

##### Pre-Seeded Team Relationship
The seed script automatically establishes a confirmed team relationship (`Demo Advocate 1 ↔ Demo Advocate 2`). You can immediately test:
```http
GET /api/advocates/team-mates
Authorization: Bearer <advocate1_jwt_token>
```
*Returns Demo Advocate 2 in Demo Advocate 1's team list.*

##### Manual OTP Team Connection Flow
```text
Login as Demo Advocate 1
        ↓
Search for Demo Advocate 2 (by name or BAR ID)
        ↓
POST /api/advocates/:advocate2Id/team-request
        ↓
POST /api/advocates/team-request/:requestId/verify  (Body: { "otp": "<received_otp>" })
        ↓
GET /api/advocates/team-mates (Team relationship confirmed)
```

---

#### 4. Normal User Profile & Like Testing

##### Fetch Seeded Advocate Profile
```http
GET /api/advocates/:advocateId
```
*Returns full advocate profile details, `likeCount`, `isLiked` (user-specific), and confirmed `team` mates list.*

##### Like / Unlike Advocate
```http
POST /api/advocates/:advocateId/like
Authorization: Bearer <user_jwt_token>
```
```http
DELETE /api/advocates/:advocateId/like
Authorization: Bearer <user_jwt_token>
```

---

## IPC & BNS Legal Content APIs

The **Legal Content System** provides separate, dedicated database models and endpoints for **IPC** (Indian Penal Code) and **BNS** (Bharatiya Nyaya Sanhita). 

The underlying architecture uses completely separate Prisma database models (`IPCSection` and `BNSSection`), separate Content Creator endpoints, and separate public discovery/search endpoints. No `actType` field is used.

### Authorization Summary & Permission Matrix

| API | Public | Normal User | Advocate | Content Creator |
| :--- | :--- | :--- | :--- | :--- |
| `GET /api/ipc` | ✅ | ✅ | ✅ | ✅ |
| `GET /api/ipc/:ipcId` | ✅ | ✅ | ✅ | ✅ |
| `GET /api/ipc/search` | ✅ | ✅ | ✅ | ✅ |
| `POST /api/admin/ipc` | ❌ | ❌ | ❌ | ✅ |
| `PATCH /api/admin/ipc/:ipcId` | ❌ | ❌ | ❌ | ✅ |
| `GET /api/bns` | ✅ | ✅ | ✅ | ✅ |
| `GET /api/bns/:bnsId` | ✅ | ✅ | ✅ | ✅ |
| `GET /api/bns/search` | ✅ | ✅ | ✅ | ✅ |
| `POST /api/admin/bns` | ❌ | ❌ | ❌ | ✅ |
| `PATCH /api/admin/bns/:bnsId` | ❌ | ❌ | ❌ | ✅ |

---

### 1. Content Creator — Create IPC Section

- **Endpoint:** `POST /api/admin/ipc`
- **Headers:**
  - `Content-Type: application/json`
  - `Authorization: Bearer <content_creator_jwt_token>` (or `auth_token` cookie)
- **Keywords Representation:** Array of strings (e.g. `["IPC Section 302", "murder", "Indian Penal Code"]`)

#### Postman Example Request
```http
POST /api/admin/ipc
Content-Type: application/json
Authorization: Bearer <content_creator_jwt_token>

{
  "sectionNo": "302",
  "heading": "Punishment for murder",
  "paragraph": "Whoever commits murder shall be punished with death, or imprisonment for life, and shall also be liable to fine.",
  "explanation": "This section explains the punishment applicable to a person who commits murder under IPC.",
  "content": "Additional detailed legal provisions and judicial precedents regarding murder.",
  "metaTitle": "IPC Section 302 - Punishment for Murder",
  "keywords": [
    "IPC Section 302",
    "murder",
    "Indian Penal Code"
  ],
  "metaDescription": "Information about IPC Section 302 and punishment for murder."
}
```

#### Successful Response (201 Created)
```json
{
  "success": true,
  "message": "IPC section created successfully",
  "data": {
    "id": "c1f7a2d8-5b4e-4e6f-8d9e-1a2b3c4d5e6f",
    "sectionNo": "302",
    "heading": "Punishment for murder",
    "paragraph": "Whoever commits murder shall be punished with death, or imprisonment for life, and shall also be liable to fine.",
    "explanation": "This section explains the punishment applicable to a person who commits murder under IPC.",
    "content": "Additional detailed legal provisions and judicial precedents regarding murder.",
    "metaTitle": "IPC Section 302 - Punishment for Murder",
    "keywords": [
      "IPC Section 302",
      "murder",
      "Indian Penal Code"
    ],
    "metaDescription": "Information about IPC Section 302 and punishment for murder."
  }
}
```

---

### 2. Content Creator — Create BNS Section

- **Endpoint:** `POST /api/admin/bns`
- **Headers:**
  - `Content-Type: application/json`
  - `Authorization: Bearer <content_creator_jwt_token>` (or `auth_token` cookie)

#### Postman Example Request
```http
POST /api/admin/bns
Content-Type: application/json
Authorization: Bearer <content_creator_jwt_token>

{
  "sectionNo": "103",
  "heading": "Punishment for murder under BNS",
  "paragraph": "Whoever commits murder shall be punished with death or imprisonment for life, and shall also be liable to fine.",
  "explanation": "Section 103 under Bharatiya Nyaya Sanhita corresponds to IPC Section 302.",
  "content": "Comparative legal analysis between BNS 103 and legacy IPC 302.",
  "metaTitle": "BNS Section 103 - Punishment for Murder",
  "keywords": [
    "BNS Section 103",
    "murder",
    "Bharatiya Nyaya Sanhita"
  ],
  "metaDescription": "Information about BNS Section 103."
}
```

---

### 3. Content Creator — Edit IPC / BNS Sections

#### Edit IPC Section
```http
PATCH /api/admin/ipc/c1f7a2d8-5b4e-4e6f-8d9e-1a2b3c4d5e6f
Content-Type: application/json
Authorization: Bearer <content_creator_jwt_token>

{
  "heading": "Punishment for murder (Updated Definition)",
  "metaTitle": "Updated IPC Section 302 SEO Title"
}
```

#### Edit BNS Section
```http
PATCH /api/admin/bns/e2a1f9d3-6c5b-4a3d-9e8f-7a6b5c4d3e2f
Content-Type: application/json
Authorization: Bearer <content_creator_jwt_token>

{
  "explanation": "Updated explanation of BNS Section 103 provisions."
}
```

---

### 4. Public IPC Endpoints (No Auth Required)

#### List IPC Sections
```http
GET /api/ipc?page=1&limit=15
```
*Note: IPC sections are always returned in ascending legal section order (1, 2, 3, ..., 9, 10, 11, 29, 29A, 30, ...).*

#### Single IPC Section View
```http
GET /api/ipc/c1f7a2d8-5b4e-4e6f-8d9e-1a2b3c4d5e6f
```

#### Search IPC Sections
```http
GET /api/ipc/search?q=murder&page=1&limit=15
```
```http
GET /api/ipc/search?q=302
```
*Note: Searches exclusively within the `IPCSection` database table and maintains legal section ascending order.*

---

### 5. Public BNS Endpoints (No Auth Required)

#### List BNS Sections
```http
GET /api/bns?page=1&limit=15
```
*Note: BNS sections are always returned in ascending legal section order (1, 2, 3, ..., 9, 10, 11, 20, 100, ...).*

#### Single BNS Section View
```http
GET /api/bns/e2a1f9d3-6c5b-4a3d-9e8f-7a6b5c4d3e2f
```

#### Search BNS Sections
```http
GET /api/bns/search?q=murder&page=1&limit=15
```
```http
GET /api/bns/search?q=103
```
*Note: Searches exclusively within the `BNSSection` database table and maintains legal section ascending order.*

---

### Validation & Error Responses

#### Missing Required Field
```json
{
  "success": false,
  "message": "Validation failed.",
  "errors": [
    {
      "field": "heading",
      "message": "Heading is required"
    }
  ]
}
```

#### Forbidden Client Field (`actType` or `createdBy`)
```json
{
  "success": false,
  "message": "Field 'actType' cannot be provided by the client"
}
```

#### Duplicate Section Number within Act
```json
{
  "success": false,
  "message": "This IPC section already exists"
}
```

#### Unauthorized (401 Unauthorized)
```json
{
  "success": false,
  "message": "Authentication required. Please login."
}
```

#### Forbidden Role (403 Forbidden)
```json
{
  "success": false,
  "message": "Access forbidden. Insufficient permissions."
}
```

---

## Advocate Forgot Password / Password Reset

The **Advocate Password Reset System** allows advocates to securely recover access to their account using their **registered email address** or **registered mobile number**. 

The process uses cryptographically secure 6-digit OTP verification followed by a single-use password reset token.

### Security Summary

- **OTP Expiration:** 10 minutes
- **Max OTP Attempts:** 5 attempts (after 5 failed tries, the OTP is invalidated)
- **Reset Token Expiration:** 15 minutes (single-use token)
- **Rate Limiting:** Maximum 3 password reset requests per 15 minutes per IP
- **Account Enumeration Protection:** Generic success response returned to prevent discovering registered advocate accounts

---

### Step-by-Step API Flow

```text
              ADVOCATE
                  │
                  ▼
          Forgot Password
                  │
          ┌───────┴────────┐
          ▼                ▼
       EMAIL             PHONE
          │                │
          └───────┬────────┘
                  ▼
   POST /api/advocate/forgot-password
                  │
                  ▼
             Send OTP (10 min expiry)
                  │
                  ▼
   POST /api/advocate/verify-reset-otp
                  │
                  ▼
    Returns Reset Token (15 min expiry)
                  │
                  ▼
   POST /api/advocate/reset-password
                  │
                  ▼
      Password Updated & Saved
                  │
                  ▼
   Existing Login: POST /api/auth/advocate/login
```

---

### 1. Request Password Reset OTP

- **Endpoint:** `POST /api/advocate/forgot-password`
- **Rate Limiter:** 3 requests / 15 mins

#### Postman Example Request — Email Flow
```http
POST /api/advocate/forgot-password
Content-Type: application/json

{
  "email": "advocate@example.com"
}
```

#### Postman Example Request — Phone Flow
```http
POST /api/advocate/forgot-password
Content-Type: application/json

{
  "phone": "9876543210"
}
```

#### Successful Response (200 OK)
```json
{
  "success": true,
  "message": "If an advocate account exists with the provided details, an OTP has been sent."
}
```

---

### 2. Resend Password Reset OTP

- **Endpoint:** `POST /api/advocate/resend-reset-otp`
- **Behavior:** Invalidates previous active OTP and dispatches a fresh 6-digit OTP to the advocate's registered email or phone.

```http
POST /api/advocate/resend-reset-otp
Content-Type: application/json

{
  "email": "advocate@example.com"
}
```

---

### 3. Verify Reset OTP

- **Endpoint:** `POST /api/advocate/verify-reset-otp`
- **Behavior:** Verifies OTP code, enforces 5-attempt limit, and returns a single-use `resetToken`.

#### Postman Example Request — Email
```http
POST /api/advocate/verify-reset-otp
Content-Type: application/json

{
  "email": "advocate@example.com",
  "otp": "482913"
}
```

#### Postman Example Request — Phone
```http
POST /api/advocate/verify-reset-otp
Content-Type: application/json

{
  "phone": "9876543210",
  "otp": "482913"
}
```

#### Successful Response (200 OK)
```json
{
  "success": true,
  "message": "OTP verified successfully",
  "resetToken": "c7f91a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f"
}
```

---

### 4. Reset Password

- **Endpoint:** `POST /api/advocate/reset-password`
- **Behavior:** Validates single-use `resetToken`, checks matching `newPassword` and `confirmPassword`, hashes new password with bcrypt, updates Advocate account, and invalidates reset tokens.

#### Postman Example Request
```http
POST /api/advocate/reset-password
Content-Type: application/json

{
  "resetToken": "c7f91a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f",
  "newPassword": "NewStrongPassword123!",
  "confirmPassword": "NewStrongPassword123!"
}
```

#### Successful Response (200 OK)
```json
{
  "success": true,
  "message": "Password reset successfully. You can now login with your new password."
}
```

---

### 5. Login with New Password

Use the existing Advocate login endpoint with your updated credentials:

```http
POST /api/auth/advocate/login
Content-Type: application/json

{
  "email": "advocate@example.com",
  "password": "NewStrongPassword123!"
}
```

---

### Error Responses

#### Mismatched Passwords (400 Bad Request)
```json
{
  "success": false,
  "message": "Validation failed.",
  "errors": [
    {
      "field": "confirmPassword",
      "message": "New password and confirm password do not match"
    }
  ]
}
```

#### Exceeded Attempt Limit (400 Bad Request)
```json
{
  "success": false,
  "message": "Maximum OTP verification attempts exceeded. Please request a new OTP."
}
```

#### Invalid / Used Reset Token (400 Bad Request)
```json
{
  "success": false,
  "message": "Invalid or expired password reset token. Please restart the password reset process."
}
```

---

## Seed Advocate Team Members

### Purpose
The Advocate Team Member seeding feature generates demo teammate relationships for existing advocates in the database, allowing frontend and API demonstrations to display active Advocate Teams out of the box.

### Command
Execute the project's standard seed command:

```bash
npm run seed
```

### Seed Behavior & Rules
- **3 Unique Teammates**: Every advocate in the database receives at least 3 unique teammates.
- **Self-referential Prohibition**: An advocate is never added as their own teammate (`advocateId != teammateId`).
- **Idempotency & Duplicate Prevention**: Existing teammate relationships are checked prior to insertion; running the seed multiple times is safe and will not create duplicate records.
- **Minimum Advocate Requirement**: A minimum of **4 advocates** must exist in the database to seed 3 unique teammates per advocate.
- **Pre-verified State**: Seeded teammate relationships are stored directly in the `AdvocateTeamMate` model representing established/verified team members.
- **No Real OTP Sent**: Demonstrations bypass the production SMS OTP verification workflow during seeding.

---

## Advocate Profile Verification Status

### Overview
Authenticated Advocates can retrieve their current profile verification status from the backend at any point in their account lifecycle (`NOT_SUBMITTED`, `PENDING`, `APPROVED`, or `REJECTED`).

### Endpoint
```http
GET /api/advocate/profile/verification-status
```

### Authentication
- **Required**: Advocate Authentication
- Identity is determined strictly from the authenticated JWT session / cookie (`req.user.id`).
- Accepts `Authorization: Bearer <advocateToken>` header or `auth_token` HTTP-only cookie.
- Does NOT accept `advocateId` query parameters or body attributes.

---

### Permission Matrix

| Action | Unauthenticated | Normal User | Advocate | Admin |
| :--- | :---: | :---: | :---: | :---: |
| Check own verification status | ❌ | ❌ | ✅ | — |
| View approved own profile preview | ❌ | ❌ | ✅ | — |
| Approve Advocate | ❌ | ❌ | ❌ | ✅ |
| Reject Advocate | ❌ | ❌ | ❌ | ✅ |

---

### Response Specifications by Approval State

#### 1. Profile Not Submitted (`NOT_SUBMITTED`)
Returned when an Advocate has registered but has not yet submitted their completed profile for Admin verification (`submittedForApprovalAt` is null).

**Response (200 OK):**
```json
{
  "success": true,
  "status": "NOT_SUBMITTED",
  "message": "Your profile has not been submitted for admin approval."
}
```

#### 2. Pending Admin Review (`PENDING`)
Returned when an Advocate has submitted their profile and it is awaiting Admin verification.

**Response (200 OK):**
```json
{
  "success": true,
  "status": "PENDING",
  "message": "Your profile is pending admin approval.",
  "submittedAt": "2026-09-12T10:30:00.000Z"
}
```
*Note: Full profile preview is NOT returned in this state.*

#### 3. Approved (`APPROVED`)
Returned when the Admin has verified and approved the Advocate profile. Returns the complete sanitized Advocate profile preview.

**Response (200 OK):**
```json
{
  "success": true,
  "status": "APPROVED",
  "message": "Your profile has been approved.",
  "profile": {
    "id": "679ddd27-aa0f-49cc-9c9d-e73c4e03ee48",
    "fullName": "Demo Advocate",
    "name": "Demo Advocate",
    "email": "advocate@example.com",
    "phone": "9888812345",
    "gender": "Male",
    "barCouncilId": "BAR12345",
    "barId": "BAR12345",
    "profilePhotoUrl": "https://example.com/photo.jpg",
    "profileImage": "https://example.com/photo.jpg",
    "experienceYears": 8,
    "experience": 8,
    "casesHandled": 45,
    "practiceAreas": ["Criminal Law", "Civil Law"],
    "bestPracticeArea": "Criminal Law",
    "lawType": "Criminal Law",
    "topCourtPractised": "Delhi High Court",
    "courtPractice": ["Delhi High Court", "Supreme Court of India"],
    "languagesSpoken": ["English", "Hindi"],
    "state": "Delhi",
    "city": "New Delhi",
    "pincode": "110001",
    "officeAddress": "Office 101, Delhi High Court Chamber",
    "about": "Experienced criminal defense advocate with 8 years of practice.",
    "bio": "Experienced criminal defense advocate with 8 years of practice.",
    "voiceCallPricePer15Min": 450,
    "videoCallPricePer15Min": 750,
    "offlineVisitingFee": 1000,
    "officeVisitDurationMinutes": 60,
    "averageRating": null,
    "totalReviews": 0,
    "status": "ACTIVE",
    "accountStatus": "ACTIVE",
    "approvalStatus": "APPROVED"
  }
}
```

#### 4. Rejected (`REJECTED`)
Returned when the Admin has rejected the Advocate profile. Includes the rejection reason when provided by the Admin.

**Response (200 OK):**
```json
{
  "success": true,
  "status": "REJECTED",
  "message": "Your profile has been rejected.",
  "rejectionReason": "Please provide valid Bar Council information."
}
```

---

### Error Responses

#### Missing / Invalid Authentication (401 Unauthorized)
```json
{
  "success": false,
  "message": "Authentication required. Please login."
}
```

#### Forbidden Access — Non-Advocate Role (403 Forbidden)
```json
{
  "success": false,
  "message": "Access forbidden. Advocate role required."
}
```

---

## Centralized Error Logging

### Overview
The backend includes a centralized, fail-safe error-logging system that automatically captures API and server-side errors into the database without requiring custom `try/catch` or manual logging code inside every API controller or service.

### Database Model (`ErrorLog`)
Error logs are stored in the PostgreSQL database in the `ErrorLog` table via Prisma ORM.

#### Fields
| Field Name | Type | Description |
|---|---|---|
| `id` | String (UUID) | Unique record identifier |
| `ipAddress` | String? | Originating request IP address (supports `x-forwarded-for` reverse proxies) |
| `method` | String | HTTP method (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`) |
| `url` | String | Requested API URL (e.g. `/api/advocate/profile`) |
| `path` | String? | Request path without query parameters |
| `statusCode` | Int | HTTP status code (e.g. `400`, `401`, `403`, `404`, `500`, `502`) |
| `errorName` | String? | Error class/type name (e.g. `ZodError`, `DatabaseError`, `Error`) |
| `errorMessage` | String (Text) | Detailed error message |
| `errorStack` | String? (Text) | Complete server-side stack trace for debugging |
| `date` | String | Canonical date string (`YYYY-MM-DD`) |
| `time` | String | Canonical time string (`HH:mm:ss`) |
| `userId` | String? | Authenticated user ID (if request is authenticated) |
| `userType` | String? | Authenticated user type (`USER`, `ADVOCATE`, `ADMIN`, `CONTENT_CREATOR`) |
| `requestId` | String? | Correlation/Request ID (if present in headers) |
| `createdAt` | DateTime | Timestamp of record creation (`@default(now())`) |

### Error Flow
```text
               Incoming Request
                      │
                      ▼
               Express Router
                      │
                      ▼
            Controller / Service
                      │
                Error Occurs
                      │
                      ▼
            Global Error Handler
                      │
                      ▼
          Sanitize Sensitive Data
           (Aadhaar, JWT, Passwords)
                      │
                      ▼
         Save ErrorLog to Database
             (Fail-Safe Isolated)
                      │
                      ▼
        Return Original API Error Response
```

### Sensitive Data Protection Rules
- **Aadhaar Protection**: 12-digit Aadhaar numbers are automatically redacted before database insertion (e.g., `XXXX-XXXX-9012`).
- **Token & Credentials Protection**: Bearer tokens, raw JWTs, passwords, password hashes, and OTPs are redacted (`[REDACTED_TOKEN]`, `[REDACTED_JWT]`, `[REDACTED]`).
- **Fail-Safe Mechanism**: If saving the error log to the database fails, the error logger catches the exception gracefully without disrupting or altering the client API error response.

### Sample Database Record
```json
{
  "id": "ae15af46-3205-4156-9306-77ff8b2184b0",
  "ipAddress": "127.0.0.1",
  "method": "POST",
  "url": "/api/advocate/profile",
  "path": "/api/advocate/profile",
  "statusCode": 500,
  "errorName": "DatabaseError",
  "errorMessage": "Unable to update advocate profile",
  "errorStack": "Error: Unable to update advocate profile\n    at AdvocateService.updateProfile (...)\n    at AdvocateController.update (...)",
  "date": "2026-09-14",
  "time": "12:30:00",
  "userId": "316a5ead-ddfb-4384-b166-180463c8f32e",
  "userType": "ADVOCATE",
  "requestId": null,
  "createdAt": "2026-09-14T12:30:00.000Z"
}
```

### Postman & Manual Testing Guide
1. Start the backend server (`npm run dev` or `npm start`).
2. Send an API request in Postman that intentionally produces an error (e.g. `GET /api/nonexistent-route` for `404`, or `POST /api/auth/user/login/send-otp` with `{}` for `400`).
3. Observe the API response format (remains clean and unchanged).
4. Query the `ErrorLog` table in PostgreSQL or via Prisma:
   ```bash
   npx prisma studio
   ```
5. Verify the newly generated `ErrorLog` record contains all mandatory fields:
   - `ipAddress` → Present (e.g., `127.0.0.1` or client IP)
   - `date` → Present (`YYYY-MM-DD`)
   - `time` → Present (`HH:mm:ss`)
   - `url` → Correct API endpoint
   - `method` → Correct HTTP method (`GET`, `POST`, etc.)
   - `statusCode` → Correct HTTP status (`404`, `400`, `500`, etc.)
   - `errorMessage` → Detailed message (sanitized)
   - `errorStack` → Detailed stack trace (when available)

### Automated Test Suite
Run the automated e2e test suite covering 500 errors, 404 routes, 400 validation, authenticated user logs, unauthenticated logs, fail-safe isolation, and Aadhaar redaction:
```bash
node scratch/test-centralized-error-logging-e2e.js
```

---

## Normal User Account Deletion With OTP + 30-Day Grace Period

### Overview
Logged-in Normal Users can request account deletion. Upon OTP verification, the account enters a **30-day soft-delete grace period** (`status = DELETION_PENDING`). The account is **not permanently deleted immediately**.

### System Architecture & Workflow

```text
                    NORMAL USER
                         │
                         ▼
                 Request Deletion (`POST /api/user/delete-account/request-otp`)
                         │
                         ▼
                  OTP to Phone (Registered Phone)
                         │
                         ▼
                   Verify OTP (`POST /api/user/delete-account/verify-otp`)
                         │
                         ▼
                `DELETION_PENDING` (30-Day Grace Period)
                         │
             ┌───────────┴───────────┐
             │                       │
          Login                  No Login
       within 30 days          for 30 days
             │                       │
             ▼                       ▼
          `ACTIVE`               Move Data
   (Deletion Cancelled)              │
             │                       ▼
             │                  `DeletedUser`
             │                       │
             │                       ▼
             │               Delete Active Account
             │
             ▼
       Continue Normally
```

---

### Database Models

#### 1. `User` Schema Additions
```prisma
enum UserStatus {
  ACTIVE
  DELETION_PENDING
}

model User {
  // Existing User fields...
  status              UserStatus  @default(ACTIVE)
  deletionRequestedAt DateTime?
  scheduledDeletionAt DateTime?
}
```

#### 2. `DeletedUser` Schema
```prisma
model DeletedUser {
  id                  String   @id @default(uuid())
  originalUserId      String   @unique
  fullName            String
  email               String
  phone               String
  city                String?
  state               String?
  pincode             String?
  latitude            Float?
  longitude           Float?
  profileData         Json?
  reason              String?
  deletionRequestedAt DateTime
  deletedAt           DateTime @default(now())
  createdAt           DateTime @default(now())

  @@index([originalUserId])
  @@index([email])
  @@index([phone])
}
```

---

### API Endpoints

#### 1. Request Account Deletion OTP
* **Endpoint:** `POST /api/user/delete-account/request-otp`
* **Authentication:** `USER` required (`requireAuth`, `requireRole('USER')`)
* **Headers:** `Authorization: Bearer <user_jwt_token>` (or `auth_token` cookie)
* **Pre-conditions:**
  - User ID must come from the authenticated token session.
  - Returns `400 Bad Request` if user is already `DELETION_PENDING`.
* **Response (200 OK):**
  ```json
  {
    "success": true,
    "message": "OTP has been sent to your registered phone number."
  }
  ```

#### 2. Verify Deletion OTP & Schedule Deletion
* **Endpoint:** `POST /api/user/delete-account/verify-otp`
* **Authentication:** `USER` required (`requireAuth`, `requireRole('USER')`)
* **Request Body:**
  ```json
  {
    "otp": "123456"
  }
  ```
* **Post-conditions:**
  - Sets `status = DELETION_PENDING`.
  - Sets `deletionRequestedAt = current timestamp`.
  - Sets `scheduledDeletionAt = current timestamp + 30 days`.
  - Clears `auth_token` cookie and invalidates current session access.
* **Response (200 OK):**
  ```json
  {
    "success": true,
    "message": "Your account is scheduled for deletion after 30 days.",
    "scheduledDeletionAt": "2026-10-14T10:30:00.000Z"
  }
  ```

---

### Grace Period & Login Cancellation Mechanics

1. **Login Within 30 Days (Cancellation)**:
   - If the user authenticates via login (`POST /api/auth/user/login/verify-otp` or `/verify-email-otp`) while `status = DELETION_PENDING` and `scheduledDeletionAt > now`:
   - Deletion request is automatically cancelled.
   - Status returns to `ACTIVE`, and timestamps are cleared (`deletionRequestedAt = null`, `scheduledDeletionAt = null`).
   - **Response (200 OK):**
     ```json
     {
       "success": true,
       "message": "Login successful. Your account deletion request has been cancelled.",
       "token": "eyJhbGci..."
     }
     ```

2. **Login After 30 Days (Finalized Deletion)**:
   - If 30 days have passed (`scheduledDeletionAt <= now`), login is rejected.
   - Account data is moved to `DeletedUser`, and original `User` record is removed.
   - **Response (400 Bad Request):**
     ```json
     {
       "success": false,
       "message": "This account has been deleted."
     }
     ```

3. **Automatic Scheduled Cleanup**:
   - An automated background worker runs periodically to process accounts where `scheduledDeletionAt <= now`.
   - Data transfer to `DeletedUser` and removal of original `User` row occur in an atomic database transaction (`$transaction`).

4. **Re-registration Policy**:
   - Once an account is permanently deleted, unique constraints on `User.email` and `User.phone` are freed up.
   - The user is allowed to register a new account in the future using the same email or phone number.

---

### Step-by-Step Postman Testing Guide

#### Step 1 — Login as Normal User
1. `POST /api/auth/user/login/send-otp` with `{ "phone": "9876543210" }`.
2. `POST /api/auth/user/login/verify-otp` with `{ "phone": "9876543210", "otp": "123456" }`.
3. Save returned `token`.

#### Step 2 — Request Account Deletion OTP
1. Send `POST /api/user/delete-account/request-otp` with header `Authorization: Bearer <user_token>`.
2. Expected response:
   ```json
   {
     "success": true,
     "message": "OTP has been sent to your registered phone number."
   }
   ```

#### Step 3 — Verify OTP & Enter Grace Period
1. Send `POST /api/user/delete-account/verify-otp` with body `{ "otp": "123456" }` and header `Authorization: Bearer <user_token>`.
2. Expected response:
   ```json
   {
     "success": true,
     "message": "Your account is scheduled for deletion after 30 days.",
     "scheduledDeletionAt": "2026-10-14T10:30:00.000Z"
   }
   ```
3. Check PostgreSQL database: `status = DELETION_PENDING`, `scheduledDeletionAt` is set 30 days in future.

#### Step 4 — Login During Grace Period (Cancel Deletion)
1. Send `POST /api/auth/user/login/send-otp` for the same phone number.
2. Send `POST /api/auth/user/login/verify-otp` with `{ "otp": "123456" }`.
3. Expected response:
   ```json
   {
     "success": true,
     "message": "Login successful. Your account deletion request has been cancelled.",
     "token": "..."
   }
   ```
4. Verify database: `status = ACTIVE`, `scheduledDeletionAt = null`.

#### Step 5 — Test Expired Deletion & Re-registration
1. Re-verify deletion OTP to enter `DELETION_PENDING`.
2. In PostgreSQL / Prisma, update `scheduledDeletionAt` to 31 days in past.
3. Attempt login or wait for background job process.
4. Verify original `User` row is removed, archive created in `DeletedUser`, and new registration with same phone/email succeeds.

---

### Automated E2E Test Suite
Run the 13-stage automated end-to-end test suite:
```bash
node scratch/test-user-account-deletion-e2e.js
```

---

## Advocate Account Deletion With OTP, Admin Review, and 30-Day Reactivation

### Overview
Logged-in Advocates can initiate an account deletion request. Upon 2-step OTP verification, the account enters a **30-day pending deletion period** (`deletionStatus = PENDING`). The account is **not permanently deleted immediately**.

During this 30-day grace period:
- The Advocate is **immediately hidden from all Normal User search, profile listing, discovery, and booking availability APIs**.
- The Advocate cannot send new team requests.
- The request appears in the Admin Panel for review (`GET /api/admin/advocates/deletion-requests`).
- **If the Advocate logs in within 30 days**, the deletion request is **automatically cancelled**, and the account is restored to normal active operation without resetting Admin approval or block status.
- **If Admin cancels the deletion**, the request is cancelled (`deletionStatus = NONE`) and account is restored.
- **If 30 days expire or Admin permanently deletes**, Advocate data is transactionally archived into `DeletedAdvocate`, foreign keys are cleaned up, and the original account is removed/disabled. Future logins are rejected.

---

### Business Flow Architecture

```text
                    ADVOCATE
                       │
                       ▼
               Request Deletion (`POST /api/advocate/delete-account/request-otp`)
                       │
                       ▼
                OTP → Registered Phone
                       │
                       ▼
                 Verify OTP (`POST /api/advocate/delete-account/verify-otp`)
                       │
                       ▼
              `PENDING_DELETION`
                       │
                       ▼
            Hidden From Normal Users & Bookings
                       │
                  30-Day Period
                       │
          ┌────────────┴────────────┐
          │                         │
   Advocate Login               No Login
   Within 30 Days              for 30 Days
          │                         │
          ▼                         ▼
 Cancel Deletion              Admin Review /
          │                   Automatic Expiry
          ▼                         │
       ACTIVE                 ┌─────┴─────┐
          │                   │           │
          ▼                CANCEL      PERMANENT
   Normal Operation       DELETION      DELETE
                              │           │
                              ▼           ▼
                           ACTIVE    DeletedAdvocate
                                          │
                                          ▼
                                  Original Account
                                  Removed/Disabled
```

---

### Database Schema Models

#### 1. `AdvocateDeletionStatus` Enum & `Advocate` Model Additions
```prisma
enum AdvocateDeletionStatus {
  NONE
  PENDING
}

model Advocate {
  // Existing fields...
  deletionStatus      AdvocateDeletionStatus @default(NONE)
  deletionRequestedAt DateTime?
  scheduledDeletionAt DateTime?
}
```

#### 2. `DeletedAdvocate` Archive Model
```prisma
model DeletedAdvocate {
  id                       String                 @id @default(uuid())
  originalAdvocateId       String                 @unique
  fullName                 String
  email                    String
  phone                    String
  barCouncilId             String
  gender                   String?
  aadhaarNumber            String?
  state                    String
  city                     String
  pincode                  String?
  experienceYears         Int?
  casesHandled             Int?
  bestPracticeArea         String?
  about                    String?
  courtPractice            String[]
  languagesSpoken          String[]
  completeAddress          String?
  voiceCallPricePer15Min   Decimal?
  videoCallPricePer15Min   Decimal?
  offlineVisitingFee       Decimal?
  officeVisitDurationMinutes Int?
  averageRating            Decimal?
  totalReviews            Int                    @default(0)
  profileData             Json?
  approvalStatus           AdvocateApprovalStatus
  deletionRequestedAt      DateTime
  deletedAt                DateTime               @default(now())
  createdAt                DateTime               @default(now())

  @@index([originalAdvocateId])
  @@index([email])
  @@index([phone])
  @@index([barCouncilId])
}
```

---

### Advocate API Endpoints

#### 1. Request Deletion OTP
* **Endpoint:** `POST /api/advocate/delete-account/request-otp`
* **Authentication:** `ADVOCATE` required (`requireAuth`, `requireRole('ADVOCATE')`)
* **Headers:** `Authorization: Bearer <advocate_jwt_token>` (or `auth_token` cookie)
* **Pre-conditions:**
  - Advocate ID is obtained strictly from authenticated session token.
  - Returns `400 Bad Request` if deletion request is already `PENDING`.
* **Response (200 OK):**
  ```json
  {
    "success": true,
    "message": "OTP has been sent to your registered phone number."
  }
  ```

#### 2. Verify Deletion OTP & Enter Pending Deletion
* **Endpoint:** `POST /api/advocate/delete-account/verify-otp`
* **Authentication:** `ADVOCATE` required (`requireAuth`, `requireRole('ADVOCATE')`)
* **Request Body:**
  ```json
  {
    "otp": "123456"
  }
  ```
* **Post-conditions:**
  - Sets `deletionStatus = PENDING`.
  - Sets `deletionRequestedAt = current timestamp`.
  - Sets `scheduledDeletionAt = current timestamp + 30 days`.
  - Clears `auth_token` cookie session.
* **Response (200 OK):**
  ```json
  {
    "success": true,
    "message": "Your account deletion request has been submitted for admin review.",
    "scheduledDeletionAt": "2026-10-16T14:00:00.000Z"
  }
  ```

---

### Admin API Endpoints

#### 1. Fetch Pending Advocate Deletion Requests
* **Endpoint:** `GET /api/admin/advocates/deletion-requests`
* **Authentication:** `ADMIN` required (`requireAuth`, `requireRole('ADMIN')`)
* **Response (200 OK):**
  ```json
  {
    "success": true,
    "data": [
      {
        "id": "advocate-uuid",
        "name": "Jane Doe",
        "email": "jane@example.com",
        "phone": "9876543210",
        "barCouncilId": "BAR/123/2020",
        "approvalStatus": "APPROVED",
        "status": "ACTIVE",
        "deletionStatus": "PENDING",
        "deletionRequestedAt": "2026-09-16T14:00:00.000Z",
        "scheduledDeletionAt": "2026-10-16T14:00:00.000Z"
      }
    ]
  }
  ```

#### 2. Admin Cancel Deletion Request
* **Endpoint:** `PATCH /api/admin/advocates/:advocateId/cancel-deletion`
* **Authentication:** `ADMIN` required (`requireAuth`, `requireRole('ADMIN')`)
* **Response (200 OK):**
  ```json
  {
    "success": true,
    "message": "Advocate account deletion has been cancelled successfully."
  }
  ```

#### 3. Admin Permanent Delete Advocate Account
* **Endpoint:** `DELETE /api/admin/advocates/:advocateId/permanent`
* **Authentication:** `ADMIN` required (`requireAuth`, `requireRole('ADMIN')`)
* **Response (200 OK):**
  ```json
  {
    "success": true,
    "message": "Advocate account permanently deleted."
  }
  ```

---

### Postman Testing Guide (10 Test Cases)

#### Test 1 — Request Deletion OTP
1. Authenticate as Advocate using `POST /api/auth/advocate/login` or OTP login.
2. Send `POST /api/advocate/delete-account/request-otp` with `Authorization: Bearer <advocate_token>`.
3. Verify response:
   ```json
   {
     "success": true,
     "message": "OTP has been sent to your registered phone number."
   }
   ```

#### Test 2 — Verify OTP & Submit Request
1. Send `POST /api/advocate/delete-account/verify-otp` with body `{ "otp": "123456" }`.
2. Verify response:
   ```json
   {
     "success": true,
     "message": "Your account deletion request has been submitted for admin review."
   }
   ```
3. Check DB: `deletionStatus = PENDING`, `scheduledDeletionAt` set 30 days ahead.

#### Test 3 — Verify Hidden Profile & Availability
1. Call public Advocate APIs:
   - `GET /api/advocates` (Directory)
   - `GET /api/advocates/:id` (Public Profile)
   - `GET /api/advocates/search` (Team Search)
2. Verify pending Advocate is completely hidden (404 / excluded).

#### Test 4 — Admin View Deletion Requests
1. Authenticate as Admin (`POST /api/admin/login`).
2. Send `GET /api/admin/advocates/deletion-requests`.
3. Verify pending Advocate appears in list with deletion timestamps.

#### Test 5 — Advocate Login Within 30 Days (Auto-Reactivation)
1. Perform Advocate login (`POST /api/auth/advocate/login` or OTP login) before `scheduledDeletionAt`.
2. Verify response:
   ```json
   {
     "success": true,
     "message": "Login successful. Your account deletion request has been cancelled and your account is active again.",
     "token": "..."
   }
   ```
3. Check DB: `deletionStatus = NONE`, `deletionRequestedAt = null`, `scheduledDeletionAt = null`.
4. Verify Advocate is visible in public directory again.

#### Test 6 — Admin Cancel Deletion
1. Request deletion again for Advocate.
2. Send Admin request `PATCH /api/admin/advocates/:advocateId/cancel-deletion`.
3. Verify response:
   ```json
   {
     "success": true,
     "message": "Advocate account deletion has been cancelled successfully."
   }
   ```

#### Test 7 — Admin Permanent Delete
1. Request deletion for Advocate.
2. Send Admin request `DELETE /api/admin/advocates/:advocateId/permanent`.
3. Verify response:
   ```json
   {
     "success": true,
     "message": "Advocate account permanently deleted."
   }
   ```
4. Verify `DeletedAdvocate` record created and original `Advocate` row removed.

#### Test 8 — Login After 30 Days (Deletion Finalized & Rejected)
1. Set `scheduledDeletionAt` 31 days in past.
2. Attempt Advocate login (`POST /api/auth/advocate/login`).
3. Verify response:
   ```json
   {
     "success": false,
     "message": "This Advocate account has been deleted."
   }
   ```
4. Verify no token is issued and `DeletedAdvocate` archive exists.

#### Test 9 — Invalid OTP Handling
1. Send `POST /api/advocate/delete-account/verify-otp` with incorrect OTP (`000000`).
2. Verify deletion request is NOT created and Advocate status remains unchanged.

#### Test 10 — Unauthorized Access to Admin APIs
1. Call `GET /api/admin/advocates/deletion-requests` using a Normal User or Advocate token.
2. Verify response: `403 Forbidden` (`Access forbidden. Insufficient permissions.`).

---

## User Rights

The **User Rights** feature enables authenticated **Content Creators** to create, update, and manage legal rights information for citizens. Published User Rights are publicly visible and accessible without authentication to normal users and visitors.

This system is completely isolated from Blogs and IPC/BNS legal sections, backed by a dedicated `UserRight` database table.

---

### Initial Seed Data Categories

The database seed provides 6 initial legal rights categories:

1. **Children Rights** — Protection, education, healthcare, identity, dignity, and anti-exploitation protections.
2. **Consumer Rights** — Safety, information, choice, fair treatment, and remedies against unfair trade practices.
3. **Tenant Rights** — Legal occupation protections, notice, privacy, maintenance, and unlawful eviction safeguards.
4. **Employee Rights** — Fair employment conditions, wages, workplace safety, working hours, and anti-harassment laws.
5. **Women Rights** — Equality, dignity, safety, property inheritance, POSH protections, and anti-discrimination safeguards.
6. **Digital and Privacy Rights** — Personal data protection, communication privacy, and safeguards against unauthorized access.

#### Seeding Command
To seed or re-seed the initial categories idempotently:

```bash
npx prisma db seed
```

*Note: The seed is strictly idempotent. Running it multiple times does not create duplicate categories and never deletes custom user rights created by Content Creators.*

---

### Database Model (`UserRight`)

```prisma
model UserRight {
  id            String          @id @default(uuid())
  title         String
  description   String          @db.Text
  photo         String?
  photoPublicId String?
  createdBy     String?
  createdAt     DateTime        @default(now())
  updatedAt     DateTime        @updatedAt

  creator       ContentCreator? @relation(fields: [createdBy], references: [id], onDelete: SetNull)

  @@index([createdBy])
  @@index([createdAt])
}
```

---

### Authorization & Permission Matrix

| Endpoint | Method | Public | Normal User | Advocate | Content Creator |
| :--- | :--- | :---: | :---: | :---: | :---: |
| `/api/user-rights` | `GET` | ✅ | ✅ | ✅ | ✅ |
| `/api/user-rights/:id` | `GET` | ✅ | ✅ | ✅ | ✅ |
| `/api/admin/user-rights` | `POST` | ❌ | ❌ | ❌ | ✅ |
| `/api/admin/user-rights/:id` | `PATCH` | ❌ | ❌ | ❌ | ✅ |
| `/api/admin/user-rights/:id` | `DELETE` | ❌ | ❌ | ❌ | ✅ |

---

### Endpoints Reference

#### 1. Content Creator — Create User Right
- **Endpoint:** `POST /api/admin/user-rights`
- **Authentication:** `CONTENT_CREATOR` role required (`requireAuth`, `requireRole('CONTENT_CREATOR')`)
- **Content-Type:** `multipart/form-data` (or `application/json` if no photo is attached)
- **Request Fields:**
  - `title` *(string, required)*: Non-empty title (max 255 chars).
  - `description` *(string, required)*: Detailed explanation of the right.
  - `photo` *(file, optional)*: Image file (`JPEG`, `JPG`, `PNG`, `WEBP`, max 5MB).
- **Response (201 Created):**
  ```json
  {
    "success": true,
    "message": "User Right created successfully",
    "data": {
      "id": "dcdd551f-2e37-408f-afb4-59d955030bff",
      "title": "Right to Equality",
      "description": "Every citizen has the right to equality before the law and equal protection of the laws.",
      "photo": "https://res.cloudinary.com/.../rights_sample.png",
      "createdAt": "2026-09-18T10:00:00.000Z",
      "updatedAt": "2026-09-18T10:00:00.000Z"
    }
  }
  ```

---

#### 2. Public — Get All User Rights
- **Endpoint:** `GET /api/user-rights`
- **Authentication:** None (Public)
- **Query Parameters:**
  - `page` *(optional, integer, default: 1)*
  - `limit` *(optional, integer, default: 10, max: 50)*
- **Ordering:** Deterministic database ordering by `createdAt DESC` (newest first).
- **Response (200 OK):**
  ```json
  {
    "success": true,
    "data": [
      {
        "id": "dcdd551f-2e37-408f-afb4-59d955030bff",
        "title": "Right to Equality",
        "description": "Every citizen has the right to equality before the law and equal protection of the laws.",
        "photo": "https://res.cloudinary.com/.../equality.png",
        "createdAt": "2026-09-18T10:00:00.000Z",
        "updatedAt": "2026-09-18T10:00:00.000Z"
      }
    ],
    "pagination": {
      "currentPage": 1,
      "limit": 10,
      "totalRights": 1,
      "totalPages": 1,
      "hasNextPage": false,
      "hasPreviousPage": false
    }
  }
  ```

---

#### 3. Public — Get Single User Right
- **Endpoint:** `GET /api/user-rights/:id`
- **Authentication:** None (Public)
- **Response (200 OK):**
  ```json
  {
    "success": true,
    "data": {
      "id": "dcdd551f-2e37-408f-afb4-59d955030bff",
      "title": "Right to Equality",
      "description": "Every citizen has the right to equality before the law and equal protection of the laws.",
      "photo": "https://res.cloudinary.com/.../equality.png",
      "createdAt": "2026-09-18T10:00:00.000Z",
      "updatedAt": "2026-09-18T10:00:00.000Z"
    }
  }
  ```
- **Error Response (404 Not Found):**
  ```json
  {
    "success": false,
    "message": "User Right not found"
  }
  ```

---

#### 4. Content Creator — Update User Right
- **Endpoint:** `PATCH /api/admin/user-rights/:id`
- **Authentication:** `CONTENT_CREATOR` role required
- **Content-Type:** `multipart/form-data` or `application/json`
- **Request Fields (Optional):**
  - `title` *(string)*: Updated title.
  - `description` *(string)*: Updated description.
  - `photo` *(file)*: New image file to replace existing photo. Previous photo asset on Cloudinary is automatically deleted upon replacement.
- **Response (200 OK):**
  ```json
  {
    "success": true,
    "message": "User Right updated successfully",
    "data": {
      "id": "dcdd551f-2e37-408f-afb4-59d955030bff",
      "title": "Right to Equality & Non-Discrimination",
      "description": "Updated detailed text...",
      "photo": "https://res.cloudinary.com/.../new_photo.png",
      "createdAt": "2026-09-18T10:00:00.000Z",
      "updatedAt": "2026-09-18T10:05:00.000Z"
    }
  }
  ```

---

#### 5. Content Creator — Delete User Right
- **Endpoint:** `DELETE /api/admin/user-rights/:id`
- **Authentication:** `CONTENT_CREATOR` role required
- **Behavior:** Permanently removes database record and deletes associated image from Cloudinary storage if present.
- **Response (200 OK):**
  ```json
  {
    "success": true,
    "message": "User Right deleted successfully"
  }
  ```

---

### Postman Testing Guide

#### 1. Content Creator Login
- **Method:** `POST`
- **URL:** `http://localhost:5000/api/admin/login`
- **Body (`raw JSON`):**
  ```json
  {
    "email": "creator@example.com",
    "password": "your_password"
  }
  ```
- **Save Token:** Copy `token` from response to use in `Authorization: Bearer <token>` for creator requests.

#### 2. Create User Right (with image)
- **Method:** `POST`
- **URL:** `http://localhost:5000/api/admin/user-rights`
- **Headers:** `Authorization: Bearer <creator_token>`
- **Body (`form-data`):**
  - `title` *(Text)*: `Right to Equality`
  - `description` *(Text)*: `Every citizen has the right to equality before the law.`
  - `photo` *(File)*: Select an image (`.png` / `.jpg` / `.webp`)

#### 3. Public List
- **Method:** `GET`
- **URL:** `http://localhost:5000/api/user-rights?page=1&limit=10`
- **Headers:** *(None required)*

#### 4. Public Single Record
- **Method:** `GET`
- **URL:** `http://localhost:5000/api/user-rights/<user_right_id>`
- **Headers:** *(None required)*

#### 5. Update User Right
- **Method:** `PATCH`
- **URL:** `http://localhost:5000/api/admin/user-rights/<user_right_id>`
- **Headers:** `Authorization: Bearer <creator_token>`
- **Body (`form-data` or `raw JSON`):**
  ```json
  {
    "title": "Right to Equality (Amended)",
    "description": "Comprehensive explanation of Article 14 rights."
  }
  ```

#### 6. Delete User Right
- **Method:** `DELETE`
- **URL:** `http://localhost:5000/api/admin/user-rights/<user_right_id>`
- **Headers:** `Authorization: Bearer <creator_token>`

---

## Guides

The **Guides** module enables authenticated **Content Creators** to create, edit, and delete comprehensive legal and procedural guides. Guides are **publicly accessible** to all visitors and normal users without requiring authentication.

---

### Database Model (`Guide`)

```prisma
model Guide {
  id          String          @id @default(uuid())
  title       String
  description String          @db.Text
  createdBy   String?
  createdAt   DateTime        @default(now())
  updatedAt   DateTime        @updatedAt

  creator     ContentCreator? @relation(fields: [createdBy], references: [id], onDelete: SetNull)

  @@index([createdBy])
  @@index([createdAt])
}
```

---

### Seeded Demo Guides

The backend includes idempotent seed data for five comprehensive, production-grade legal awareness guides:

1. **How to File a Complaint:** Covers understanding grievance nature (criminal, consumer, civil, administrative), gathering evidence, identifying competent authorities, structured drafting, acknowledgement reference tracking, and legal counsel guidance.
2. **How to Send a Legal Notice:** Covers purpose, recovery/contract/tenancy/consumer notice scenarios, drafting essentials, RPAD/speed post delivery proof, recipient response possibilities, and pre-litigation significance.
3. **How to Find the Right Lawyer:** Covers practice-area specialization, Bar Council verification, court standing, transparent fee structures, consultation preparation, territorial jurisdiction, and VakeelSetu advocate discovery.
4. **How to File for Divorce:** Covers applicable personal laws (Hindu, Special Marriage, Indian Divorce, Muslim, Parsi), mutual-consent vs. contested divorce, child custody, alimony/maintenance, Stridhan protection, court jurisdiction, and counseling/mediation stages.
5. **How to Register Property:** Covers 30-year title searches, Mother Deed & Encumbrance Certificates, agreement to sell vs. sale deed, stamp duty/registration fee calculations, Sub-Registrar biometric verification, and post-registration municipal mutation.

To execute or re-run the seed idempotently:
```bash
npx prisma db seed
```
*(Running the seed multiple times safely updates the existing demo guides without wiping custom creator content or generating duplicate records).*

---

### Authorization & Permission Matrix

| Endpoint | Method | Public | Normal User | Advocate | Content Creator |
| :--- | :--- | :---: | :---: | :---: | :---: |
| `/api/guides` | `GET` | ✅ | ✅ | ✅ | ✅ |
| `/api/guides/:id` | `GET` | ✅ | ✅ | ✅ | ✅ |
| `/api/admin/guides` | `POST` | ❌ | ❌ | ❌ | ✅ |
| `/api/admin/guides/:id` | `PATCH` | ❌ | ❌ | ❌ | ✅ |
| `/api/admin/guides/:id` | `DELETE` | ❌ | ❌ | ❌ | ✅ |

---

### Endpoints Reference

#### 1. Public — Get All Guides
- **Endpoint:** `GET /api/guides`
- **Authentication:** None (Public)
- **Query Parameters:**
  - `page` *(optional, integer, default: 1)*
  - `limit` *(optional, integer, default: 10, max: 50)*
- **Ordering:** Deterministic database ordering by `createdAt DESC` (newest first).
- **Response (200 OK):**
  ```json
  {
    "success": true,
    "data": [
      {
        "id": "e305e94b-1422-45e5-be45-81ca04df45e9",
        "title": "How to Choose the Right Advocate in India",
        "description": "Choosing an advocate is a crucial decision that requires understanding jurisdiction, specializations, and fee agreements...",
        "createdAt": "2026-09-18T11:42:00.000Z",
        "updatedAt": "2026-09-18T11:42:00.000Z"
      }
    ],
    "pagination": {
      "currentPage": 1,
      "limit": 10,
      "totalGuides": 1,
      "totalPages": 1,
      "hasNextPage": false,
      "hasPreviousPage": false
    }
  }
  ```

---

#### 2. Public — Get Single Guide
- **Endpoint:** `GET /api/guides/:id`
- **Authentication:** None (Public)
- **Response (200 OK):**
  ```json
  {
    "success": true,
    "data": {
      "id": "e305e94b-1422-45e5-be45-81ca04df45e9",
      "title": "How to Choose the Right Advocate in India",
      "description": "Detailed guide content...",
      "createdAt": "2026-09-18T11:42:00.000Z",
      "updatedAt": "2026-09-18T11:42:00.000Z"
    }
  }
  ```
- **Error Response (404 Not Found):**
  ```json
  {
    "success": false,
    "message": "Guide not found"
  }
  ```

---

#### 3. Content Creator — Create Guide
- **Endpoint:** `POST /api/admin/guides`
- **Authentication:** `CONTENT_CREATOR` role required (`requireAuth`, `requireRole('CONTENT_CREATOR')`)
- **Content-Type:** `application/json`
- **Request Body:**
  ```json
  {
    "title": "How to Find the Right Advocate",
    "description": "Detailed educational guide content explaining steps, consultation preparation, and engagement agreements."
  }
  ```
- **Response (201 Created):**
  ```json
  {
    "success": true,
    "message": "Guide created successfully",
    "data": {
      "id": "e305e94b-1422-45e5-be45-81ca04df45e9",
      "title": "How to Find the Right Advocate",
      "description": "Detailed educational guide content...",
      "createdAt": "2026-09-18T11:42:00.000Z",
      "updatedAt": "2026-09-18T11:42:00.000Z"
    }
  }
  ```
- **Validation Errors (400 Bad Request):**
  ```json
  {
    "success": false,
    "message": "Title is required and must not be empty"
  }
  ```

---

#### 4. Content Creator — Update Guide
- **Endpoint:** `PATCH /api/admin/guides/:id`
- **Authentication:** `CONTENT_CREATOR` role required
- **Content-Type:** `application/json`
- **Request Body (Partial updates allowed):**
  ```json
  {
    "title": "How to Find the Right Advocate (Updated)",
    "description": "Updated guide description..."
  }
  ```
- **Response (200 OK):**
  ```json
  {
    "success": true,
    "message": "Guide updated successfully",
    "data": {
      "id": "e305e94b-1422-45e5-be45-81ca04df45e9",
      "title": "How to Find the Right Advocate (Updated)",
      "description": "Updated guide description...",
      "createdAt": "2026-09-18T11:42:00.000Z",
      "updatedAt": "2026-09-18T11:45:00.000Z"
    }
  }
  ```
- **Error Responses:**
  - `404 Not Found`: If guide ID does not exist.
  - `400 Bad Request`: If title or description is empty string/whitespace.

---

#### 5. Content Creator — Delete Guide
- **Endpoint:** `DELETE /api/admin/guides/:id`
- **Authentication:** `CONTENT_CREATOR` role required
- **Response (200 OK):**
  ```json
  {
    "success": true,
    "message": "Guide deleted successfully"
  }
  ```
- **Error Response (404 Not Found):**
  ```json
  {
    "success": false,
    "message": "Guide not found"
  }
  ```

---

### Postman Testing Guide

#### 1. Content Creator Login
- **Method:** `POST`
- **URL:** `http://localhost:5000/api/admin/login`
- **Body (`raw JSON`):**
  ```json
  {
    "email": "creator@example.com",
    "password": "your_password"
  }
  ```
- **Save Token:** Copy `token` from response to use in `Authorization: Bearer <creator_token>` header.

#### 2. Create Guide
- **Method:** `POST`
- **URL:** `http://localhost:5000/api/admin/guides`
- **Headers:**
  - `Authorization: Bearer <creator_token>`
  - `Content-Type: application/json`
- **Body (`raw JSON`):**
  ```json
  {
    "title": "How to Find the Right Advocate",
    "description": "Detailed guide description..."
  }
  ```

#### 3. Public List All Guides
- **Method:** `GET`
- **URL:** `http://localhost:5000/api/guides?page=1&limit=10`
- **Headers:** *(None required)*

#### 4. Public Get Single Guide
- **Method:** `GET`
- **URL:** `http://localhost:5000/api/guides/<guide_id>`
- **Headers:** *(None required)*

#### 5. Update Guide
- **Method:** `PATCH`
- **URL:** `http://localhost:5000/api/admin/guides/<guide_id>`
- **Headers:**
  - `Authorization: Bearer <creator_token>`
  - `Content-Type: application/json`
- **Body (`raw JSON`):**
  ```json
  {
    "title": "Updated Guide Title",
    "description": "Updated content..."
  }
  ```

#### 6. Delete Guide
- **Method:** `DELETE`
- **URL:** `http://localhost:5000/api/admin/guides/<guide_id>`
- **Headers:** `Authorization: Bearer <creator_token>`

#### 7. Unauthorized / Forbidden Checks
- Attempt `POST /api/admin/guides` without `Authorization` header -> Verify `401 Unauthorized`.
- Attempt `POST /api/admin/guides` with a Normal User or Advocate token -> Verify `403 Forbidden`.
- Attempt `GET /api/guides/00000000-0000-0000-0000-000000000000` -> Verify `404 Not Found`.

---

## Updates

The **Updates** module enables authenticated **Content Creators** to post, edit, and delete platform and legal updates (showing what was previously in place with `oldDescription` and what is new with `newDescription`). Updates are **publicly accessible** to all visitors and normal users without requiring authentication.

---

### Database Model (`Update`)

```prisma
model Update {
  id             String          @id @default(uuid())
  title          String
  oldDescription String          @db.Text
  newDescription String          @db.Text
  createdBy      String?
  createdAt      DateTime        @default(now())
  updatedAt      DateTime        @updatedAt

  creator        ContentCreator? @relation(fields: [createdBy], references: [id], onDelete: SetNull)

  @@index([createdBy])
  @@index([createdAt])
}
```

---

### Seeded Demo Updates

The backend includes idempotent seed data for three legally responsible, production-grade legal and regulatory updates:

1. **Important Changes in Consumer Law:**
   - **`oldDescription`:** Explains the existing Consumer Protection Act, 2019 framework, 3-tier Consumer Commissions (District, State, National), online filing mechanisms (e-Daakhil, NCH), and the baseline 2020 e-commerce rules.
   - **`newDescription`:** Explains the Consumer Protection (E-Commerce) (Amendment) Rules, 2026 (notified September 2026), focusing on transparent merchant disclosures, authentic listing descriptions, prompt grievance redressal, and practical tips on preserving transaction records for dispute resolution.

2. **New Digital Privacy Regulations:**
   - **`oldDescription`:** Details the previous statutory landscape under Section 43A of the IT Act, 2000, the 2011 SPDI rules, and the baseline principles established by the Digital Personal Data Protection Act, 2023.
   - **`newDescription`:** Details the Digital Personal Data Protection Rules, 2025 (notified November 2025), explaining operational rules for Data Fiduciaries, Data Principal rights (access, correction, erasure, nomination), the Data Protection Board of India, and phased enforcement timelines.

3. **Recent Developments in Property and Land-Record Rules:**
   - **`oldDescription`:** Explains the traditional state-level property registration framework under the Registration Act, 1908, local revenue systems (Khata/Patta mutation), Sub-Registrar offices, and the need for comprehensive title due diligence.
   - **`newDescription`:** Outlines the Digital India Land Records Modernization Programme (DILRMP) 3.0 (2026–2031) announced in September 2026, explaining GIS-enabled spatial mapping, standardisation of digital land records, and reiterating that digital records assist transparency but do not replace legal title searches under State/UT property laws.

To execute or re-run the seed idempotently:
```bash
npx prisma db seed
```
*(Running the seed multiple times safely updates the existing demo updates without wiping custom content or creating duplicates).*

---

### Authorization & Permission Matrix

| Endpoint | Method | Public | Normal User | Advocate | Content Creator |
| :--- | :--- | :---: | :---: | :---: | :---: |
| `/api/updates` | `GET` | ✅ | ✅ | ✅ | ✅ |
| `/api/updates/:id` | `GET` | ✅ | ✅ | ✅ | ✅ |
| `/api/admin/updates` | `POST` | ❌ | ❌ | ❌ | ✅ |
| `/api/admin/updates/:id` | `PATCH` | ❌ | ❌ | ❌ | ✅ |
| `/api/admin/updates/:id` | `DELETE` | ❌ | ❌ | ❌ | ✅ |

Normal Users, Advocates, and unauthenticated visitors cannot create, update, or delete updates. All modification attempts without valid `CONTENT_CREATOR` role return standard `401 Unauthorized` or `403 Forbidden` responses.

---

### Endpoints Reference

#### 1. Public — Get All Updates
- **Endpoint:** `GET /api/updates`
- **Authentication:** None (Public)
- **Query Parameters:**
  - `page` *(optional, integer, default: 1)*
  - `limit` *(optional, integer, default: 10, max: 50)*
- **Ordering:** Deterministic database ordering by `createdAt DESC` (newest first).
- **Response (200 OK):**
  ```json
  {
    "success": true,
    "data": [
      {
        "id": "1cea7e26-893f-4157-a85b-8ed2a82c045f",
        "title": "Updated Legal Consultation Process",
        "oldDescription": "Previously, users had to contact advocates manually to arrange a consultation.",
        "newDescription": "Users can now view advocate profiles and book consultations directly through the platform.",
        "createdAt": "2026-09-21T05:50:00.000Z",
        "updatedAt": "2026-09-21T05:50:00.000Z"
      }
    ],
    "pagination": {
      "currentPage": 1,
      "limit": 10,
      "totalUpdates": 1,
      "totalPages": 1,
      "hasNextPage": false,
      "hasPreviousPage": false
    }
  }
  ```

---

#### 2. Public — Get Single Update
- **Endpoint:** `GET /api/updates/:id`
- **Authentication:** None (Public)
- **Response (200 OK):**
  ```json
  {
    "success": true,
    "data": {
      "id": "1cea7e26-893f-4157-a85b-8ed2a82c045f",
      "title": "Updated Legal Consultation Process",
      "oldDescription": "Previously, users had to contact advocates manually to arrange a consultation.",
      "newDescription": "Users can now view advocate profiles and book consultations directly through the platform.",
      "createdAt": "2026-09-21T05:50:00.000Z",
      "updatedAt": "2026-09-21T05:50:00.000Z"
    }
  }
  ```
- **Error Response (404 Not Found):**
  ```json
  {
    "success": false,
    "message": "Update not found"
  }
  ```

---

#### 3. Content Creator — Create Update
- **Endpoint:** `POST /api/admin/updates`
- **Authentication:** `CONTENT_CREATOR` role required (`requireAuth`, `requireRole('CONTENT_CREATOR')`)
- **Content-Type:** `application/json`
- **Request Body:**
  ```json
  {
    "title": "Updated Legal Consultation Process",
    "oldDescription": "Previously, users had to contact advocates manually to arrange a consultation.",
    "newDescription": "Users can now view advocate profiles and book consultations directly through the platform."
  }
  ```
- **Response (201 Created):**
  ```json
  {
    "success": true,
    "message": "Update created successfully",
    "data": {
      "id": "1cea7e26-893f-4157-a85b-8ed2a82c045f",
      "title": "Updated Legal Consultation Process",
      "oldDescription": "Previously, users had to contact advocates manually to arrange a consultation.",
      "newDescription": "Users can now view advocate profiles and book consultations directly through the platform.",
      "createdAt": "2026-09-21T05:50:00.000Z",
      "updatedAt": "2026-09-21T05:50:00.000Z"
    }
  }
  ```
- **Validation Errors (400 Bad Request):**
  ```json
  {
    "success": false,
    "message": "Title is required and must not be empty",
    "errors": [
      {
        "field": "title",
        "message": "Title is required and must not be empty"
      }
    ]
  }
  ```

---

#### 4. Content Creator — Update Update
- **Endpoint:** `PATCH /api/admin/updates/:id`
- **Authentication:** `CONTENT_CREATOR` role required
- **Content-Type:** `application/json`
- **Request Body (Partial updates supported):**
  ```json
  {
    "title": "Updated Legal Consultation Process (v2)",
    "oldDescription": "Previous manual process description",
    "newDescription": "New automated consultation and appointment booking flow"
  }
  ```
- **Response (200 OK):**
  ```json
  {
    "success": true,
    "message": "Update updated successfully",
    "data": {
      "id": "1cea7e26-893f-4157-a85b-8ed2a82c045f",
      "title": "Updated Legal Consultation Process (v2)",
      "oldDescription": "Previous manual process description",
      "newDescription": "New automated consultation and appointment booking flow",
      "createdAt": "2026-09-21T05:50:00.000Z",
      "updatedAt": "2026-09-21T05:55:00.000Z"
    }
  }
  ```
- **Error Responses:**
  - `404 Not Found`: If update ID does not exist.
  - `400 Bad Request`: If title, oldDescription, or newDescription contains only whitespace, or if empty body is supplied.

---

#### 5. Content Creator — Delete Update
- **Endpoint:** `DELETE /api/admin/updates/:id`
- **Authentication:** `CONTENT_CREATOR` role required
- **Response (200 OK):**
  ```json
  {
    "success": true,
    "message": "Update deleted successfully"
  }
  ```
- **Error Response (404 Not Found):**
  ```json
  {
    "success": false,
    "message": "Update not found"
  }
  ```

---

### Postman Testing Guide

#### 1. Content Creator Login
- **Method:** `POST`
- **URL:** `http://localhost:5000/api/admin/login`
- **Body (`raw JSON`):**
  ```json
  {
    "email": "creator@example.com",
    "password": "your_password"
  }
  ```
- **Save Token:** Copy `token` from response to use in `Authorization: Bearer <creator_token>` header.

#### 2. Create Update
- **Method:** `POST`
- **URL:** `http://localhost:5000/api/admin/updates`
- **Headers:**
  - `Authorization: Bearer <creator_token>`
  - `Content-Type: application/json`
- **Body (`raw JSON`):**
  ```json
  {
    "title": "Updated Legal Consultation Process",
    "oldDescription": "Previously, users had to contact advocates manually to arrange a consultation.",
    "newDescription": "Users can now view advocate profiles and book consultations directly through the platform."
  }
  ```

#### 3. Public List All Updates
- **Method:** `GET`
- **URL:** `http://localhost:5000/api/updates?page=1&limit=10`
- **Headers:** *(None required)*

#### 4. Public Get Single Update
- **Method:** `GET`
- **URL:** `http://localhost:5000/api/updates/<update_id>`
- **Headers:** *(None required)*

#### 5. Update Update
- **Method:** `PATCH`
- **URL:** `http://localhost:5000/api/admin/updates/<update_id>`
- **Headers:**
  - `Authorization: Bearer <creator_token>`
  - `Content-Type: application/json`
- **Body (`raw JSON`):**
  ```json
  {
    "title": "Updated Legal Consultation Process (v2)",
    "oldDescription": "Previous manual process description",
    "newDescription": "New automated consultation and appointment booking flow"
  }
  ```

#### 6. Delete Update
- **Method:** `DELETE`
- **URL:** `http://localhost:5000/api/admin/updates/<update_id>`
- **Headers:** `Authorization: Bearer <creator_token>`

#### 7. Unauthorized / Forbidden Checks
- Attempt `POST /api/admin/updates` without `Authorization` header -> Verify `401 Unauthorized`.
- Attempt `POST /api/admin/updates` with a Normal User or Advocate token -> Verify `403 Forbidden`.
- Attempt `PATCH /api/admin/updates/<update_id>` as Normal User -> Verify `403 Forbidden`.
- Attempt `DELETE /api/admin/updates/<update_id>` as Advocate -> Verify `403 Forbidden`.
- Attempt `GET /api/updates/00000000-0000-0000-0000-000000000000` -> Verify `404 Not Found`.

---

## Advocate Online/Offline Status

The **Advocate Online/Offline Status** feature allows platform users to see in real-time whether an Advocate is actively online or offline. Rather than relying solely on explicit login and logout events (which fails if the app crashes, loses internet connectivity, or is force-closed), the backend implements a resilient **`isOnline` + `lastSeenAt` + Heartbeat Timeout** architecture.

---

### Architecture & Key Mechanisms

1. **Heartbeat & Activity Tracking:**
   - Every confirmed activity (successful login, heartbeat ping, or manual online toggle) updates:
     - `isOnline = true`
     - `lastSeenAt = current server time (UTC)`
2. **Configurable Timeout:**
   - Controlled via environment variable:
     ```env
     ADVOCATE_ONLINE_TIMEOUT_SECONDS=120
     ```
   - Defaults to **120 seconds** if not explicitly set.
3. **Dynamic Effective Online Status Calculation:**
   - When public users or clients query advocate profiles, directory lists, search results, saved lawyers, or liked lawyers, the backend computes:
     $$\text{Effective Online} = \text{isOnline} \land (\text{current time} - \text{lastSeenAt} \le \text{timeout})$$
   - If an advocate's heartbeat has lapsed beyond the configured timeout, the API dynamically returns `isOnline: false` without requiring continuous database background write jobs.
4. **Safety & Access Control:**
   - Blocked (`status: BLOCKED`), unapproved (`approvalStatus != APPROVED`), or pending-deletion (`deletionStatus: PENDING`) advocates remain excluded from user discovery regardless of their online status.

---

### Endpoints Overview

| Method | Endpoint | Auth Required | Role | Description |
|---|---|---|---|---|
| `POST` | `/api/advocate/heartbeat` | Yes (JWT) | `ADVOCATE` | Updates advocate heartbeat (`isOnline = true`, `lastSeenAt = now`) |
| `PATCH` | `/api/advocate/online-status` | Yes (JWT) | `ADVOCATE` | Explicitly toggles online/offline status |
| `POST` | `/api/advocate/logout` | Yes (JWT) | `ADVOCATE` | Logs out advocate and sets `isOnline = false` |
| `GET` | `/api/advocates` | Optional | Any | Directory list returning effective `isOnline` & `lastSeenAt` |
| `GET` | `/api/advocates/:id` | Optional | Any | Public profile returning effective `isOnline` & `lastSeenAt` |
| `GET` | `/api/saved-lawyers` | Yes (JWT) | `USER` | User's saved lawyers with effective online status |
| `GET` | `/api/user/liked-advocates` | Yes (JWT) | `USER` | User's liked advocates with effective online status |

---

### API Details

#### 1. Advocate Heartbeat
- **URL:** `POST /api/advocate/heartbeat`
- **Authentication:** `ADVOCATE` only (`Authorization: Bearer <token>`)
- **Request Body:** None
- **Response (200 OK):**
  ```json
  {
    "success": true,
    "message": "Advocate status updated",
    "data": {
      "isOnline": true,
      "lastSeenAt": "2026-09-21T10:30:00.000Z"
    }
  }
  ```

#### 2. Manual Change Online Status
- **URL:** `PATCH /api/advocate/online-status`
- **Authentication:** `ADVOCATE` only (`Authorization: Bearer <token>`)
- **Request Body (`raw JSON`):**
  ```json
  {
    "isOnline": true
  }
  ```
  *(or `"isOnline": false` to switch offline)*
- **Response (200 OK):**
  ```json
  {
    "success": true,
    "message": "Advocate online status updated successfully",
    "data": {
      "isOnline": true,
      "lastSeenAt": "2026-09-21T10:30:00.000Z"
    }
  }
  ```

---

### Frontend Integration & Heartbeat Strategy

1. **On Login:**
   - Advocate logs in -> backend marks `isOnline: true`, `lastSeenAt = now`.
   - Frontend starts a periodic timer (e.g., every **30–60 seconds**) to call:
     ```http
     POST /api/advocate/heartbeat
     ```
2. **On Manual Status Switch:**
   - Advocate toggles the Online/Offline UI switch:
     ```http
     PATCH /api/advocate/online-status
     { "isOnline": false }
     ```
3. **On Logout:**
   - Advocate clicks logout -> frontend calls `POST /api/advocate/logout` and stops the heartbeat timer.
4. **On Unexpected Disconnect / App Close:**
   - If the app terminates without explicit logout, after **120 seconds** (default), all public endpoints will automatically report the advocate as `isOnline: false`.

---

### Postman Testing Guide

#### Test 1 — Advocate Login
- **Method:** `POST`
- **URL:** `http://localhost:5000/api/auth/advocate/login`
- **Body (`raw JSON`):**
  ```json
  {
    "email": "advocate@example.com",
    "password": "your_password"
  }
  ```
- **Verify:** Response returns `token`, and database status is updated to `isOnline = true` and `lastSeenAt = current server time`.

#### Test 2 — Send Heartbeat
- **Method:** `POST`
- **URL:** `http://localhost:5000/api/advocate/heartbeat`
- **Headers:** `Authorization: Bearer <advocate_token>`
- **Verify (200 OK):**
  ```json
  {
    "success": true,
    "message": "Advocate status updated",
    "data": {
      "isOnline": true,
      "lastSeenAt": "..."
    }
  }
  ```

#### Test 3 — Explicit Switch Offline
- **Method:** `PATCH`
- **URL:** `http://localhost:5000/api/advocate/online-status`
- **Headers:**
  - `Authorization: Bearer <advocate_token>`
  - `Content-Type: application/json`
- **Body (`raw JSON`):**
  ```json
  {
    "isOnline": false
  }
  ```
- **Verify (200 OK):**
  ```json
  {
    "success": true,
    "message": "Advocate online status updated successfully",
    "data": {
      "isOnline": false,
      "lastSeenAt": "..."
    }
  }
  ```

#### Test 4 — Explicit Switch Online
- **Method:** `PATCH`
- **URL:** `http://localhost:5000/api/advocate/online-status`
- **Headers:**
  - `Authorization: Bearer <advocate_token>`
  - `Content-Type: application/json`
- **Body (`raw JSON`):**
  ```json
  {
    "isOnline": true
  }
  ```
- **Verify (200 OK):** Returns `isOnline: true`.

#### Test 5 — Public Advocate Profile / Directory
- **Method:** `GET`
- **URL:** `http://localhost:5000/api/advocates/<advocate_id>`
- **Verify:** Response contains `isOnline: true` and `lastSeenAt: "..."`.

#### Test 6 — Heartbeat Timeout (Automatic Offline Detection)
- Stop sending heartbeats for > 120 seconds.
- Call `GET /api/advocates/<advocate_id>` or `GET /api/advocates`.
- **Verify:** Response calculates and returns `"isOnline": false`.

#### Test 7 — Authorization Checks
- Attempt `POST /api/advocate/heartbeat` without a token -> Verify `401 Unauthorized`.
- Attempt `POST /api/advocate/heartbeat` with a Normal User token -> Verify `403 Forbidden`.
- Attempt `PATCH /api/advocate/online-status` with string `"true"` -> Verify `400 Bad Request` (Zod strict boolean validation).

---

## 45. Advocate Call Availability (Admin Approval Workflow)

The **Call Availability** feature allows Admins to control whether an Advocate is authorized and available to receive direct calls from users. 

### Key Principles & Business Logic
1. **Admin Controlled Only:** Advocates cannot decide or update their own `callAvailability` during registration, profile updates, or via any advocate-facing API.
2. **Default State:** When an Advocate registers and submits their profile for review, `callAvailability` defaults to `false`.
3. **Approval Flow:** During the approval process, the Admin explicitly determines whether call availability should be enabled (`true`) or disabled (`false`).
4. **Subsequent Modification:** The Admin can toggle `callAvailability` on/off at any time for an approved advocate without requiring the advocate to resubmit registration.
5. **Rejection Safety:** If an Advocate is rejected, `callAvailability` is automatically reset to `false`.
6. **Visibility vs. Call Availability:** `callAvailability` does **NOT** determine advocate directory visibility (visibility remains governed by `ACTIVE + APPROVED + not PENDING_DELETION`). An advocate with `callAvailability: false` is still discoverable if they satisfy normal visibility criteria.
7. **Independence from Online/Offline:** `callAvailability` and `isOnline` are completely independent concepts:
   - `isOnline`: Advocate is active in the application.
   - `callAvailability`: Admin has enabled this advocate to accept calls.

```text
Advocate Registration
        ↓
Profile Completed
        ↓
Profile Submitted (callAvailability = false)
        ↓
Admin Receives Profile
        ↓
Admin Reviews Profile
        ↓
Admin Approves / Rejects:
  - If Approved: Admin sets callAvailability = true OR false
  - If Rejected: callAvailability = false
        ↓
Admin Can Change Availability Later (callAvailability = true/false)
```

---

### Matrix of Online vs Call Availability

| isOnline | callAvailability | Meaning                                           |
| :--- | :--- | :--- |
| `true` | `true` | Online and available for calls |
| `true` | `false` | Online but not accepting calls |
| `false` | `true` | Configured to accept calls, but currently offline |
| `false` | `false` | Offline and not accepting calls |

---

### Admin Endpoints

#### 1. Admin Approves Advocate (With Call Availability)
- **Method:** `PATCH`
- **URL:** `/api/admin/advocates/:advocateId/approve`
- **Headers:** `Authorization: Bearer <admin_token>`
- **Request Body:**
  ```json
  {
    "approvalStatus": "APPROVED",
    "callAvailability": true
  }
  ```
  *(or `"callAvailability": false`)*
- **Response (200 OK):**
  ```json
  {
    "success": true,
    "message": "Advocate approved successfully",
    "data": {
      "id": "cm1234...",
      "name": "Demo Advocate",
      "email": "advocate@example.com",
      "approvalStatus": "APPROVED",
      "callAvailability": true
    }
  }
  ```

#### 2. Admin Toggles Call Availability (Dedicated Endpoint)
- **Method:** `PATCH`
- **URL:** `/api/admin/advocates/:advocateId/call-availability`
- **Headers:** `Authorization: Bearer <admin_token>`
- **Request Body:**
  ```json
  {
    "callAvailability": true
  }
  ```
- **Response (200 OK):**
  ```json
  {
    "success": true,
    "message": "Advocate call availability updated successfully",
    "data": {
      "id": "cm1234...",
      "name": "Demo Advocate",
      "callAvailability": true
    }
  }
  ```

#### 3. Admin Updates Advocate Status & Availability
- **Method:** `PATCH`
- **URL:** `/api/admin/advocates/:advocateId/status`
- **Headers:** `Authorization: Bearer <admin_token>`
- **Request Body:**
  ```json
  {
    "status": "APPROVED",
    "callAvailability": false
  }
  ```

#### 4. Admin View Advocate / Pending List
- **Method:** `GET`
- **URL:** `/api/admin/advocates/pending` or `/api/admin/advocates` or `/api/admin/advocates/:advocateId`
- **Response includes `callAvailability`:**
  ```json
  {
    "id": "cm1234...",
    "name": "Demo Advocate",
    "email": "advocate@example.com",
    "barCouncilId": "BC/123/2020",
    "approvalStatus": "PENDING",
    "callAvailability": false
  }
  ```

---

### Public & Discovery APIs Exposing `callAvailability`

The `callAvailability` field is automatically included in all public advocate discovery and user-facing endpoints:
- `GET /api/advocates` (Advocate Listing & Search)
- `GET /api/advocates/:id` (Advocate Public Profile Details)
- `GET /api/saved-lawyers` (Saved Advocates)
- `GET /api/user/liked-advocates` (Liked Advocates)
- `GET /api/advocates/team-mates` (Team Mates Listing)
- `GET /api/advocate/profile` (Advocate Own Profile)
- `GET /api/auth/me` (Auth Profile Verification)

Example response snippet:
```json
{
  "id": "cm1234...",
  "name": "Advocate John Doe",
  "approvalStatus": "APPROVED",
  "isOnline": true,
  "callAvailability": true
}
```

---

### Postman Testing Guide

#### Test 1 — Advocate Registration
1. Register a new Advocate and complete profile submission.
2. Call `GET /api/admin/advocates/pending` with an Admin token.
3. **Verify:**
   - `"approvalStatus": "PENDING"`
   - `"callAvailability": false`

#### Test 2 — Admin Approves With Calls Enabled
1. Admin sends `PATCH /api/admin/advocates/<advocate_id>/approve` with:
   ```json
   {
     "approvalStatus": "APPROVED",
     "callAvailability": true
   }
   ```
2. **Verify (200 OK):**
   - Response returns `"approvalStatus": "APPROVED"` and `"callAvailability": true`.

#### Test 3 — Admin Approves With Calls Disabled
1. Admin approves another Advocate via `PATCH /api/admin/advocates/<advocate_id>/approve`:
   ```json
   {
     "approvalStatus": "APPROVED",
     "callAvailability": false
   }
   ```
2. **Verify (200 OK):**
   - Response returns `"approvalStatus": "APPROVED"` and `"callAvailability": false`.

#### Test 4 — Public Advocate API Verification
1. Call `GET /api/advocates/<advocate_id>` or `GET /api/advocates`.
2. **Verify:**
   - `callAvailability` is returned in the JSON payload alongside `isOnline`.
   - The advocate is visible regardless of whether `callAvailability` is `true` or `false` (as long as `approvalStatus: "APPROVED"`).

#### Test 5 — Admin Modifies Availability for Approved Advocate
1. Admin sends `PATCH /api/admin/advocates/<advocate_id>/call-availability`:
   ```json
   {
     "callAvailability": false
   }
   ```
2. Call public profile `GET /api/advocates/<advocate_id>` and verify `callAvailability: false`.
3. Admin sends `PATCH /api/admin/advocates/<advocate_id>/call-availability`:
   ```json
   {
     "callAvailability": true
   }
   ```
4. Call public profile `GET /api/advocates/<advocate_id>` and verify `callAvailability: true`.

#### Test 6 — Authorization & Security Checks
1. Attempt `PATCH /api/admin/advocates/<advocate_id>/call-availability` with a Normal User token -> **Verify `403 Forbidden`**.
2. Attempt `PATCH /api/admin/advocates/<advocate_id>/call-availability` with an Advocate token -> **Verify `403 Forbidden`**.
3. Attempt `PUT /api/advocate/profile` as an Advocate with body `{ "callAvailability": true }` -> **Verify `400 Bad Request`** (Advocate cannot alter this field).
4. Attempt `PATCH /api/admin/advocates/<advocate_id>/call-availability` with `"callAvailability": "true"` (string) -> **Verify `400 Bad Request`** (Zod strict boolean validation).

---

# Consultancy Request API

The **Consultancy Request** feature allows authenticated **Normal Users** to book a fixed-duration legal consultation call with Admin-managed support. The backend securely determines package pricing and manages requests in a FIFO (`createdAt ASC, id ASC`) queue for Administrators.

---

## 1. Consultancy Packages & Fixed Pricing

The platform supports four fixed consultation packages. The backend strictly determines the price based on `callType` + `duration`. Clients cannot specify or manipulate pricing.

| Call Type | Duration | Price (INR) | Description |
| :--- | :---: | :---: | :--- |
| `CALL` | 15 minutes | **₹199** | Standard voice consultation (15 mins) |
| `CALL` | 30 minutes | **₹499** | Standard voice consultation (30 mins) |
| `VIDEO_CALL` | 15 minutes | **₹499** | Video consultation call (15 mins) |
| `VIDEO_CALL` | 30 minutes | **₹899** | Comprehensive video consultation call (30 mins) |

> **Pricing Rule:**
> - `CALL` + `15` = ₹199
> - `CALL` + `30` = ₹499
> - `VIDEO_CALL` + `15` = ₹499
> - `VIDEO_CALL` + `30` = ₹899
> 
> Any client-supplied `price`, `userId`, or `status` in the request body is rejected with `400 Bad Request`.

---

## 2. Authentication & Authorization Matrix

| Endpoint | Method | Role Required | Description |
| :--- | :---: | :---: | :--- |
| `/api/user/consultancy` | `POST` | `USER` | Submit a new consultancy request |
| `/api/user/consultancy` | `GET` | `USER` | Get logged-in user's consultancy history |
| `/api/user/consultancy/:id` | `GET` | `USER` | Get single consultancy request details |
| `/api/admin/consultancy` | `GET` | `ADMIN` | List all consultancy requests with FIFO ordering |
| `/api/admin/consultancy/:id/status` | `PATCH` | `ADMIN` | Mark a consultancy request as `COMPLETED` |

- **Unauthenticated** users receive `401 Unauthorized`.
- **Advocates** and **Content Creators** attempting to access User/Admin consultancy endpoints receive `403 Forbidden`.
- **Normal Users** attempting to access Admin endpoints receive `403 Forbidden`.
- Users cannot access requests belonging to other users (`404 Not Found`).

---

## 3. Status Lifecycle

```text
       [ User Submits Request ]
                  │
                  ▼
              ┌─────────┐
              │ PENDING │ ◄── (completedAt: null)
              └────┬────┘
                   │
         [ Admin Marks Completed ]
                   │
                   ▼
             ┌───────────┐
             │ COMPLETED │ ◄── (completedAt: Current Server Timestamp)
             └───────────┘
```

- Requests start as `PENDING` with `completedAt: null`.
- Admins can transition requests from `PENDING` -> `COMPLETED`.
- `COMPLETED` requests cannot be reverted to `PENDING`.

---

## 4. User API Specifications

### 4.1. Submit Consultancy Request

Create a new consultation request.

- **Endpoint:** `POST /api/user/consultancy`
- **Authentication:** `USER` (Bearer Token or `auth_token` Cookie)
- **Headers:** `Content-Type: application/json`

#### Request Body
```json
{
  "callType": "CALL",
  "duration": 15,
  "phoneNumber": "9876543210",
  "email": "user@example.com"
}
```

#### Fields
| Field | Type | Required | Allowed Values / Validation |
| :--- | :---: | :---: | :--- |
| `callType` | `String` | Yes | `"CALL"` or `"VIDEO_CALL"` |
| `duration` | `Number` | Yes | `15` or `30` |
| `phoneNumber` | `String` | Yes | Exactly 10 digits (`^\d{10}$`) |
| `email` | `String` | Yes | Valid email format |

#### Response (`201 Created`)
```json
{
  "success": true,
  "message": "Consultancy request submitted successfully",
  "data": {
    "id": "76495d46-a496-4144-8844-4860d5b4e315",
    "userId": "3e9b11e2-b062-4318-97e3-36c538cb1b21",
    "callType": "CALL",
    "duration": 15,
    "price": 199,
    "phoneNumber": "9876543210",
    "email": "user@example.com",
    "status": "PENDING",
    "completedAt": null,
    "createdAt": "2026-09-23T10:45:00.000Z",
    "updatedAt": "2026-09-23T10:45:00.000Z"
  }
}
```

---

### 4.2. Get User Consultancy History

Retrieve the authenticated user's own consultation requests.

- **Endpoint:** `GET /api/user/consultancy`
- **Authentication:** `USER`
- **Query Parameters:**
  - `page` (optional, default `1`): Page number.
  - `limit` (optional, default `10`): Items per page.

#### Response (`200 OK`)
```json
{
  "success": true,
  "data": [
    {
      "id": "76495d46-a496-4144-8844-4860d5b4e315",
      "userId": "3e9b11e2-b062-4318-97e3-36c538cb1b21",
      "callType": "CALL",
      "duration": 15,
      "price": 199,
      "phoneNumber": "9876543210",
      "email": "user@example.com",
      "status": "PENDING",
      "completedAt": null,
      "createdAt": "2026-09-23T10:45:00.000Z",
      "updatedAt": "2026-09-23T10:45:00.000Z"
    }
  ],
  "pagination": {
    "total": 1,
    "page": 1,
    "limit": 10,
    "totalPages": 1
  }
}
```

---

### 4.3. Get Single Consultancy Request

Fetch full details of a specific request owned by the authenticated user.

- **Endpoint:** `GET /api/user/consultancy/:id`
- **Authentication:** `USER`

#### Response (`200 OK`)
```json
{
  "success": true,
  "data": {
    "id": "76495d46-a496-4144-8844-4860d5b4e315",
    "userId": "3e9b11e2-b062-4318-97e3-36c538cb1b21",
    "callType": "CALL",
    "duration": 15,
    "price": 199,
    "phoneNumber": "9876543210",
    "email": "user@example.com",
    "status": "PENDING",
    "completedAt": null,
    "createdAt": "2026-09-23T10:45:00.000Z",
    "updatedAt": "2026-09-23T10:45:00.000Z"
  }
}
```

---

## 5. Admin API Specifications

### 5.1. List Consultancy Requests (FIFO Queue)

View all consultancy requests in the order received (**oldest first: `createdAt ASC, id ASC`**).

- **Endpoint:** `GET /api/admin/consultancy`
- **Authentication:** `ADMIN`
- **Query Parameters:**
  - `status` (optional): Filter by `"PENDING"` or `"COMPLETED"`.
  - `page` (optional, default `1`): Page number.
  - `limit` (optional, default `10`): Items per page.

#### Example Request
```http
GET /api/admin/consultancy?status=PENDING&page=1&limit=10
```

#### Response (`200 OK`)
```json
{
  "success": true,
  "data": [
    {
      "id": "76495d46-a496-4144-8844-4860d5b4e315",
      "userId": "3e9b11e2-b062-4318-97e3-36c538cb1b21",
      "callType": "CALL",
      "duration": 15,
      "price": 199,
      "phoneNumber": "9876543210",
      "email": "user@example.com",
      "status": "PENDING",
      "completedAt": null,
      "createdAt": "2026-09-23T10:45:00.000Z",
      "updatedAt": "2026-09-23T10:45:00.000Z",
      "user": {
        "id": "3e9b11e2-b062-4318-97e3-36c538cb1b21",
        "fullName": "Shivam Singh",
        "email": "user@example.com",
        "phone": "9876543210"
      }
    }
  ],
  "pagination": {
    "total": 1,
    "page": 1,
    "limit": 10,
    "totalPages": 1
  }
}
```

---

### 5.2. Mark Request as COMPLETED

Mark a pending consultation as completed once the call/consultation is finished.

- **Endpoint:** `PATCH /api/admin/consultancy/:id/status`
- **Authentication:** `ADMIN`
- **Headers:** `Content-Type: application/json`

#### Request Body
```json
{
  "status": "COMPLETED"
}
```

#### Response (`200 OK`)
```json
{
  "success": true,
  "message": "Consultancy request marked as COMPLETED successfully",
  "data": {
    "id": "76495d46-a496-4144-8844-4860d5b4e315",
    "userId": "3e9b11e2-b062-4318-97e3-36c538cb1b21",
    "callType": "CALL",
    "duration": 15,
    "price": 199,
    "phoneNumber": "9876543210",
    "email": "user@example.com",
    "status": "COMPLETED",
    "completedAt": "2026-09-23T11:00:00.000Z",
    "createdAt": "2026-09-23T10:45:00.000Z",
    "updatedAt": "2026-09-23T11:00:00.000Z",
    "user": {
      "id": "3e9b11e2-b062-4318-97e3-36c538cb1b21",
      "fullName": "Shivam Singh",
      "email": "user@example.com",
      "phone": "9876543210"
    }
  }
}
```

---

## 6. Error Handling

| Scenario | HTTP Status | Response Example |
| :--- | :---: | :--- |
| **Invalid Call Type** | `400 Bad Request` | `{"success": false, "message": "Call type must be either 'CALL' or 'VIDEO_CALL'."}` |
| **Invalid Duration** | `400 Bad Request` | `{"success": false, "message": "Duration must be either 15 or 30 minutes."}` |
| **Client Injected Price / UserId** | `400 Bad Request` | `{"success": false, "message": "Unrecognized key(s) in object"}` |
| **Invalid Email** | `400 Bad Request` | `{"success": false, "message": "Please enter a valid email address."}` |
| **Invalid Phone Number** | `400 Bad Request` | `{"success": false, "message": "Phone number must be exactly 10 digits."}` |
| **Invalid Admin Status Filter** | `400 Bad Request` | `{"success": false, "message": "Status filter must be either 'PENDING' or 'COMPLETED'."}` |
| **Reverting Status to PENDING** | `400 Bad Request` | `{"success": false, "message": "Status must be 'COMPLETED'."}` |
| **Request Not Found** | `404 Not Found` | `{"success": false, "message": "Consultancy request not found."}` |
| **Cross-User Request Access** | `404 Not Found` | `{"success": false, "message": "Consultancy request not found."}` |
| **Missing Authentication** | `401 Unauthorized` | `{"success": false, "message": "Authentication required. Please login."}` |
| **Forbidden Role Access** | `403 Forbidden` | `{"success": false, "message": "Access forbidden. Insufficient permissions."}` |

---

## 7. Postman Testing Guide

### Flow 1: User Experience
1. **Login as Normal User:**
   - Authenticate via `POST /api/auth/user/login/verify-otp` or `POST /api/auth/user/login/verify-email-otp`.
   - Store the user `token`.
2. **Book 15-Minute Normal Call:**
   - `POST /api/user/consultancy` with `{"callType": "CALL", "duration": 15, "phoneNumber": "9876543210", "email": "user@example.com"}`.
   - Verify `201 Created` with `"price": 199` and `"status": "PENDING"`.
3. **Book 30-Minute Normal Call:**
   - `POST /api/user/consultancy` with `{"callType": "CALL", "duration": 30, ...}`.
   - Verify `201 Created` with `"price": 499"`.
4. **Book 15-Minute Video Call:**
   - `POST /api/user/consultancy` with `{"callType": "VIDEO_CALL", "duration": 15, ...}`.
   - Verify `201 Created` with `"price": 499"`.
5. **Book 30-Minute Video Call:**
   - `POST /api/user/consultancy` with `{"callType": "VIDEO_CALL", "duration": 30, ...}`.
   - Verify `201 Created` with `"price": 899"`.
6. **View Consultation History:**
   - `GET /api/user/consultancy?page=1&limit=10`.
   - Verify list of requests created for this user.
7. **View Single Request Details:**
   - `GET /api/user/consultancy/<id>`.
   - Verify matching request object.

### Flow 2: Admin Queue & Completion
8. **Login as Admin:**
   - Authenticate via `POST /api/admin/login` (`email: "it2@techvunex.in"`, `password: "123456"`).
   - Store the admin `token`.
9. **View Pending Queue (FIFO):**
   - `GET /api/admin/consultancy?status=PENDING`.
   - Verify oldest pending request appears first in the list.
10. **Mark Request as Completed:**
    - `PATCH /api/admin/consultancy/<id>/status` with `{"status": "COMPLETED"}`.
    - Verify `200 OK`, `"status": "COMPLETED"`, and `"completedAt"` is populated with an ISO timestamp.
11. **View Completed Requests:**
    - `GET /api/admin/consultancy?status=COMPLETED`.
    - Verify request now appears under completed filter.

### Flow 3: Security & Validation Tests
12. **Price Injection Attempt:**
    - `POST /api/user/consultancy` with `{"callType": "CALL", "duration": 15, "phoneNumber": "9876543210", "email": "user@example.com", "price": 50}`.
    - Verify `400 Bad Request`.
13. **Unauthenticated Access:**
    - Send `POST /api/user/consultancy` without auth header/cookie -> Verify `401 Unauthorized`.
14. **Cross-User Access:**
    - Attempt `GET /api/user/consultancy/<other-user-request-id>` -> Verify `404 Not Found`.
15. **User Access to Admin APIs:**
    - Attempt `GET /api/admin/consultancy` with User token -> Verify `403 Forbidden`.
16. **Advocate Access to User APIs:**
    - Attempt `POST /api/user/consultancy` with Advocate token -> Verify `403 Forbidden`.

---

# Bearer Acts Legal-Content API

## 1. Overview & Hierarchy Architecture
The Bearer Acts module provides a structured, three-level legal hierarchy specifically designed for the **Content Creator** role to manage, and for the general public to read:

```text
BearerAct (Top-level Legal Category)
        ↓ (1 to many)
Act (Individual Law / Act)
        ↓ (1 to many)
ActSection (Sections & Chapters)
```

- **Content Creator Write Operations**: Single unified endpoint (`POST /api/admin/bearer-acts`) to create and update all levels of the hierarchy.
- **Public Read Access**: Full public access to read categories, acts, and sections without authentication.

---

## 2. Predefined Legal Categories
The module comes pre-seeded with 13 official legal categories:
1. Constitutional and Political
2. Civil and Property
3. Criminal
4. Commercial and Business
5. Taxation, Labour & Consumer Protection
6. Personal
7. Environment and Land
8. Economic, Trade, & Market Regulatory
9. Arbitration & Alternative Dispute Resolution (ADR)
10. Insolvency, Banking, & Debt Recovery
11. Foreign Exchange, Trade & Economic
12. Intellectual Property Rights (IPR)
13. Tech, Data & Cyber Laws

Pre-seeded Acts under `Criminal`:
- **The Bharatiya Nyaya Sanhita, 2023 (BNS)**: Seeded under `Criminal → The Bharatiya Nyaya Sanhita, 2023` (Chapters I to XX, Sections 1 to 358).
- **The Bharatiya Nagarik Suraksha Sanhita, 2023 (BNSS)**: Seeded under `Criminal → The Bharatiya Nagarik Suraksha Sanhita, 2023` (Chapters I to XXXIX, Sections 1 to 531).
- **The Bharatiya Sakshya Adhiniyam, 2023 (BSA)**: Seeded under `Criminal → The Bharatiya Sakshya Adhiniyam, 2023` (Chapters I to XII, Sections 1 to 170).
- **THE INDIAN PENAL CODE (IPC)**: Seeded under `Criminal → THE INDIAN PENAL CODE` (Chapters I to XXIII, Sections 1 to 511 + alphanumeric additions, total 576 sections).
- **THE INDIAN EVIDENCE ACT, 1872**: Seeded under `Criminal → THE INDIAN EVIDENCE ACT, 1872` (Chapters I to XI, Sections 1 to 167 + amendments, total 185 sections).
- **THE PREVENTION OF MONEY-LAUNDERING ACT, 2002**: Seeded under `Criminal → THE PREVENTION OF MONEY-LAUNDERING ACT, 2002` (Chapters I to X, Sections 1 to 75 + alphanumeric insertions 11A, 12A, 12AA, 58A, 58B, 72A and the complete Schedule, total 81 sections).
- **THE SEXUAL HARASSMENT OF WOMEN AT WORKPLACE (PREVENTION, PROHIBITION AND REDRESSAL) ACT, 2013**: Seeded under `Criminal → THE SEXUAL HARASSMENT OF WOMEN AT WORKPLACE (PREVENTION, PROHIBITION AND REDRESSAL) ACT, 2013` (Chapters I to VIII, Sections 1 to 30, total 30 sections).
- **THE NARCOTIC DRUGS AND PSYCHOTROPIC SUBSTANCES ACT, 1985**: Seeded under `Criminal → THE NARCOTIC DRUGS AND PSYCHOTROPIC SUBSTANCES ACT, 1985` (Chapters I to VI including IIA and VA, Sections 1 to 83 + alphanumeric insertions 7A, 7B, 8A, 9A, 25A, 27A, 27B, 31A, 32A, 32B, 36A-36D, 50A, 52A, 53A, 57A, 64A, 68A-68Z, 74A and THE SCHEDULE, total 129 sections).
- **THE UNLAWFUL ACTIVITIES (PREVENTION) ACT, 1967**: Seeded under `Criminal → THE UNLAWFUL ACTIVITIES (PREVENTION) ACT, 1967` (Chapters I to IV, Sections 1 to 21 + alphanumeric insertion 2A, total 22 sections).
- **THE DOWRY PROHIBITION ACT, 1961**: Seeded under `Criminal → THE DOWRY PROHIBITION ACT, 1961` (Sections 1 to 10 + alphanumeric insertions 4A, 8A, 8B, total 13 sections).
- **THE ARMS ACT, 1959**: Seeded under `Criminal → THE ARMS ACT, 1959` (Chapters I to VI, Sections 1 to 46 + alphanumeric insertions 24A, 24B, total 48 sections).
- **THE ARMS (AMENDMENT) ACT, 2019**: Seeded under `Criminal → THE ARMS (AMENDMENT) ACT, 2019` (Sections 1 to 11, total 11 sections).
- **THE PREVENTION OF CORRUPTION ACT, 1988**: Seeded under `Criminal → THE PREVENTION OF CORRUPTION ACT, 1988` (Chapters I to V including IVA, Sections 1 to 31 + alphanumeric insertions 7A, 17A, 18A, 29A, total 35 sections).
- **THE PREVENTION OF CORRUPTION (AMENDMENT) ACT, 2018**: Seeded under `Criminal → THE PREVENTION OF CORRUPTION (AMENDMENT) ACT, 2018` (Sections 1 to 19, total 19 sections).
- **THE CODE OF CRIMINAL PROCEDURE, 1973**: Seeded under `Criminal → THE CODE OF CRIMINAL PROCEDURE, 1973` (Chapters I to XXXVII including VIIA and XXIA, Sections 1 to 484 + alphanumeric insertions 25A, 41A-41D, 50A, 53A, 54A, 55A, 60A, 105A-105L, 164A, 166A-166B, 195A, 198A-198B, 265A-265L, 291A, 311A, 357A-357C, 433A, 436A, 437A, 441A, 446A, total 534 sections).
- **THE PROTECTION OF CHILDREN FROM SEXUAL OFFENCES ACT, 2012**: Seeded under `Criminal → THE PROTECTION OF CHILDREN FROM SEXUAL OFFENCES ACT, 2012` (Chapters I to IX, Sections 1 to 46 + alphanumeric insertion 42A and THE SCHEDULE, total 47 sections).
- **THE NEGOTIABLE INSTRUMENTS ACT, 1881**: Seeded under `Criminal → THE NEGOTIABLE INSTRUMENTS ACT, 1881` (Chapters I to XVII, Sections 1 to 148 + alphanumeric insertions 45A, 75A, 85A, 104A, 131A, 142A, 143A and THE SCHEDULE, total 155 sections).

Pre-seeded Acts under `Civil and Property`:
- **THE TRANSFER OF PROPERTY ACT, 1882**: Seeded under `Civil and Property → THE TRANSFER OF PROPERTY ACT, 1882` (Chapters I to VIII, Sections 1 to 137 + alphanumeric insertions 53A, 59A, 60A, 60B, 63A, 65A, 67A, 69A, 114A, 130A, 135A and THE SCHEDULE, total 148 sections).
- **THE INDIAN CONTRACT ACT, 1872**: Seeded under `Civil and Property → THE INDIAN CONTRACT ACT, 1872` (Preliminary & Chapters I to XI, Sections 1 to 266 including 19A, 178A and Schedule note, total 268 sections).
- **THE SPECIFIC RELIEF ACT, 1963**: Seeded under `Civil and Property → THE SPECIFIC RELIEF ACT, 1963` (Part I Preliminary & Part II-III Chapters I to VIII, Sections 1 to 44 including 14A, 20A, 20B, 20C and THE SCHEDULE, total 48 sections).
- **THE LIMITATION ACT, 1963**: Seeded under `Civil and Property → THE LIMITATION ACT, 1963` (Parts I to V, Sections 1 to 32 including state amendment Section 30A and THE SCHEDULE, total 32 sections).
- **THE SALE OF GOODS ACT, 1930**: Seeded under `Civil and Property → THE SALE OF GOODS ACT, 1930` (Chapters I to VII, Sections 1 to 64, 64A, 65, 66, total 67 sections).
- **THE INDIAN STAMP ACT, 1899**: Seeded under `Civil and Property → THE INDIAN STAMP ACT, 1899` (Chapters I to VIII, Sections 1 to 79 including alphanumeric insertions 3-A, 3-AA, 6-A, 10-A, 11-A, 19-A, 23-A, 47-A, 48-A, 54-A, 54-B, 64-A, 64-B, 73-A, 76-A, 77-A, total 95 sections).
- **THE REGISTRATION ACT, 1908**: Seeded under `Civil and Property → THE REGISTRATION ACT, 1908` (Parts I to XV, Sections 1 to 93 including alphanumeric insertions 16A, 23A, 32A and THE SCHEDULE, total 96 sections).
- **THE RIGHT TO FAIR COMPENSATION AND TRANSPARENCY IN LAND ACQUISITION, REHABILITATION AND RESETTLEMENT ACT, 2013**: Seeded under `Civil and Property → THE RIGHT TO FAIR COMPENSATION AND TRANSPARENCY IN LAND ACQUISITION, REHABILITATION AND RESETTLEMENT ACT, 2013` (Chapters I to XIII, Sections 1 to 114 including THE FIRST SCHEDULE, THE SECOND SCHEDULE, THE THIRD SCHEDULE, THE FOURTH SCHEDULE, and State Amendments, total 114 sections).
- **THE CODE OF CIVIL PROCEDURE, 1908**: Seeded under `Civil and Property → THE CODE OF CIVIL PROCEDURE, 1908` (Parts I to XI & Preliminary, Sections 1 to 158 + alphanumeric insertions 21A, 35A, 35B, 44A, 87A, 87B, 99A, 100A, 111A, 135A, 148A, 153A, 153B, total 171 sections). *Note: The provided PDF source contains all substantive Sections (1 to 158) of the Code of Civil Procedure, 1908 without the First Schedule Orders/Rules or Appendices; all legal sections and chapters from the PDF are faithfully seeded under the generic BearerAct hierarchy.*

Pre-seeded Acts under `Personal`:
- **THE HINDU MARRIAGE ACT, 1955**: Seeded under `Personal → THE HINDU MARRIAGE ACT, 1955` (Preliminary & Headings/Chapters I to VI, Sections 1 to 30 + alphanumeric insertions 13A, 13B, 21A, 21B, 21C, 23A, 28A, total 37 sections across 6 chapters: PRELIMINARY, HINDU MARRIAGES, RESTITUTION OF CONJUGAL RIGHTS AND JUDICIAL SEPARATION, NULLITY OF MARRIAGE AND DIVORCE, JURISDICTION AND PROCEDURE, SAVINGS AND REPEALS).
- **THE HINDU SUCCESSION ACT, 1956**: Seeded under `Personal → THE HINDU SUCCESSION ACT, 1956` (Chapters I to IV, Sections 1 to 31 including THE SCHEDULE (Heirs in Class I and Class II), total 31 sections across 4 chapters: PRELIMINARY, INTESTATE SUCCESSION, TESTAMENTARY SUCCESSION, REPEALS).
- **THE SPECIAL MARRIAGE ACT, 1954**: Seeded under `Personal → THE SPECIAL MARRIAGE ACT, 1954` (Chapters I to VIII, Sections 1 to 51 + alphanumeric insertions 21A, 27A, 39A, 40A, 40B, 40C, total 57 sections across 8 chapters: PRELIMINARY, SOLEMNIZATION OF SPECIAL MARRIAGES, REGISTRATION OF MARRIAGES CELEBRATED IN OTHER FORMS, CONSEQUENCES OF MARRIAGE UNDER THIS ACT, RESTITUTION OF CONJUGAL RIGHTS AND JUDICIAL SEPARATION, NULLITY OF MARRIAGE AND DIVORCE, JURISDICTION AND PROCEDURE, MISCELLANEOUS including THE FIRST SCHEDULE, THE SECOND SCHEDULE, THE THIRD SCHEDULE, THE FOURTH SCHEDULE, and THE FIFTH SCHEDULE).

Pre-seeded Acts under `Tech, Data & Cyber Laws`:
- **THE INFORMATION TECHNOLOGY ACT, 2000**: Seeded under `Tech, Data & Cyber Laws → THE INFORMATION TECHNOLOGY ACT, 2000` (Chapters I to XIII including XIIA, Sections 1 to 94 + alphanumeric insertions 3A, 6A, 7A, 10A, 40A, 43A, 52A, 52B, 52C, 52D, 66A, 66B, 66C, 66D, 66E, 66F, 67A, 67B, 67C, 69A, 69B, 70A, 70B, 72A, 77A, 77B, 79A, 81A, 84A, 84B, 84C and THE FIRST & SECOND SCHEDULES, total 125 sections).
- **THE DIGITAL PERSONAL DATA PROTECTION ACT, 2023**: Seeded under `Tech, Data & Cyber Laws → THE DIGITAL PERSONAL DATA PROTECTION ACT, 2023` (Chapters I to IX, Sections 1 to 44 and THE SCHEDULE, total 44 sections).

---

## 3. Content Creator Single Write API
### Endpoint
`POST /api/admin/bearer-acts`

### Headers
| Header | Value | Description |
| :--- | :--- | :--- |
| `Authorization` | `Bearer <creator_token>` | JWT token from Content Creator login |
| `Content-Type` | `application/json` | JSON payload |

### Authorization
- **Allowed Role**: `CONTENT_CREATOR`
- **Rejected**: Unauthenticated (`401`), `USER` (`403`), `ADVOCATE` (`403`), `ADMIN` (`403`).

### Request Structure
```json
{
  "type": "BEARER_ACT" | "ACT" | "SECTION",
  "operation": "CREATE" | "UPDATE",
  "data": { ... }
}
```

### Operation Payloads & Examples

#### 1. Create Bearer Act Category
```json
{
  "type": "BEARER_ACT",
  "operation": "CREATE",
  "data": {
    "name": "Criminal"
  }
}
```
**Response (201 Created):**
```json
{
  "success": true,
  "message": "Bearer Act category created successfully",
  "data": {
    "id": "18f9d638-4f24-4ba2-985e-6351829e0da1",
    "name": "Criminal",
    "createdAt": "2026-09-23T18:30:00.000Z",
    "updatedAt": "2026-09-23T18:30:00.000Z"
  }
}
```

#### 2. Update Bearer Act Category
```json
{
  "type": "BEARER_ACT",
  "operation": "UPDATE",
  "data": {
    "id": "18f9d638-4f24-4ba2-985e-6351829e0da1",
    "name": "Criminal Law & Procedure"
  }
}
```
**Response (200 OK):**
```json
{
  "success": true,
  "message": "Bearer Act category updated successfully",
  "data": {
    "id": "18f9d638-4f24-4ba2-985e-6351829e0da1",
    "name": "Criminal Law & Procedure",
    "createdAt": "2026-09-23T18:30:00.000Z",
    "updatedAt": "2026-09-23T18:35:00.000Z"
  }
}
```

#### 3. Create Act under Bearer Act Category
```json
{
  "type": "ACT",
  "operation": "CREATE",
  "data": {
    "bearerActId": "18f9d638-4f24-4ba2-985e-6351829e0da1",
    "heading": "Indian Penal Code",
    "act": "Indian Penal Code",
    "year": 1860
  }
}
```
**Response (201 Created):**
```json
{
  "success": true,
  "message": "Act created successfully",
  "data": {
    "id": "27b7de9c-d477-4b71-9257-2e1d71057c72",
    "bearerActId": "18f9d638-4f24-4ba2-985e-6351829e0da1",
    "heading": "Indian Penal Code",
    "act": "Indian Penal Code",
    "year": 1860,
    "createdAt": "2026-09-23T18:32:00.000Z",
    "updatedAt": "2026-09-23T18:32:00.000Z"
  }
}
```

#### 4. Update Act
```json
{
  "type": "ACT",
  "operation": "UPDATE",
  "data": {
    "id": "27b7de9c-d477-4b71-9257-2e1d71057c72",
    "heading": "Indian Penal Code (IPC)",
    "year": 1860
  }
}
```

#### 5. Create Section / Chapter under Act
```json
{
  "type": "SECTION",
  "operation": "CREATE",
  "data": {
    "actId": "27b7de9c-d477-4b71-9257-2e1d71057c72",
    "section": "Section 1",
    "chapterNo": 1,
    "chapterName": "Introduction",
    "title": "Title and extent of operation of the Code",
    "description": "This Act shall be called the Indian Penal Code, and shall take effect throughout India.",
    "metaData": "Chapter I Preliminary",
    "metaDescription": "Indian Penal Code Section 1 title and jurisdiction details.",
    "metaTitle": "Section 1 - Indian Penal Code"
  }
}
```
**Response (201 Created):**
```json
{
  "success": true,
  "message": "Act section created successfully",
  "data": {
    "id": "94e82b71-79e5-4f40-a35f-3dcb295ad602",
    "actId": "27b7de9c-d477-4b71-9257-2e1d71057c72",
    "section": "Section 1",
    "chapterNo": 1,
    "chapterName": "Introduction",
    "title": "Title and extent of operation of the Code",
    "description": "This Act shall be called the Indian Penal Code, and shall take effect throughout India.",
    "metaData": "Chapter I Preliminary",
    "metaDescription": "Indian Penal Code Section 1 title and jurisdiction details.",
    "metaTitle": "Section 1 - Indian Penal Code",
    "createdAt": "2026-09-23T18:33:00.000Z",
    "updatedAt": "2026-09-23T18:33:00.000Z"
  }
}
```

#### 6. Update Section / Chapter
```json
{
  "type": "SECTION",
  "operation": "UPDATE",
  "data": {
    "id": "94e82b71-79e5-4f40-a35f-3dcb295ad602",
    "title": "Updated Section Title",
    "description": "Updated legal description content"
  }
}
```

##### Clearing or Updating Chapter Information (Nullable Fields)
`chapterNo` and `chapterName` are optional and nullable (stored as SQL `NULL`, never empty string or `"null"`):
- Ideal for sections that do not have a numbered chapter (e.g., Preamble, Preliminary without chapter, Schedules, Appendices).
- **Create**: If omitted, passed as `""`, or `null`, both are stored as `null`. (Rule: If `chapterNo` is provided, `chapterName` is required).
- **Update**:
  - **Omit field (`undefined`)**: Leaves current value unchanged.
  - **Pass `""` or `null`**: Clears the field in DB (sets to `NULL`).
  - **Pass value (e.g. `"IVA"`, `"4"`, `4`)**: Updates to the trimmed string.

**Example: Clearing Chapter Information on an ActSection**
```json
{
  "type": "SECTION",
  "operation": "UPDATE",
  "data": {
    "id": "94e82b71-79e5-4f40-a35f-3dcb295ad602",
    "chapterNo": null,
    "chapterName": null
  }
}
```
*(Sending `"chapterNo": ""` and `"chapterName": ""` also clears them to `null` identically).*

---

## 4. Public Read APIs
Public APIs require **no authentication token** and are accessible to anyone.

> **Statutory Section Ordering & Chapter Headings Note:**
> - Sections are returned in **statutory order** by section/article number (`sectionOrder`), e.g. 1, 2, 2A, 3 … 51, 51A, 52 … 243, 243A … 243ZT, 244.
> - `chapterNo` and `chapterName` are informational. In major statutes split into Parts (e.g. Constitution of India, IBC, Arbitration & Conciliation Act), chapter numbers restart inside each Part. **Clients must not sort or group by `chapterNo`**. To render chapter headings, start a new heading whenever `chapterName` changes compared to the previous section in the exact order received.
> - Database section order consistency can be verified/backfilled via `npm run backfill:section-order` (dry run first, or `npm run backfill:section-order -- --apply` to update).

### 1. Get All Bearer Act Categories
```http
GET /api/bearer-acts?page=1&limit=20
```
**Response (200 OK):**
```json
{
  "success": true,
  "data": [
    {
      "id": "18f9d638-4f24-4ba2-985e-6351829e0da1",
      "name": "Criminal",
      "createdAt": "2026-09-23T18:30:00.000Z",
      "updatedAt": "2026-09-23T18:30:00.000Z"
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 13,
    "totalPages": 1
  }
}
```

### 2. Get Single Bearer Act Category (with Related Acts)
```http
GET /api/bearer-acts/:id
```
**Response (200 OK):**
```json
{
  "success": true,
  "data": {
    "id": "18f9d638-4f24-4ba2-985e-6351829e0da1",
    "name": "Criminal",
    "createdAt": "2026-09-23T18:30:00.000Z",
    "updatedAt": "2026-09-23T18:30:00.000Z",
    "acts": [
      {
        "id": "27b7de9c-d477-4b71-9257-2e1d71057c72",
        "heading": "Indian Penal Code",
        "act": "Indian Penal Code",
        "year": 1860
      }
    ]
  }
}
```

### 3. Get Acts Under a Bearer Act Category
```http
GET /api/bearer-acts/:id/acts?page=1&limit=20
```
**Response (200 OK):**
```json
{
  "success": true,
  "data": [
    {
      "id": "27b7de9c-d477-4b71-9257-2e1d71057c72",
      "bearerActId": "18f9d638-4f24-4ba2-985e-6351829e0da1",
      "heading": "Indian Penal Code",
      "act": "Indian Penal Code",
      "year": 1860,
      "createdAt": "2026-09-23T18:32:00.000Z",
      "updatedAt": "2026-09-23T18:32:00.000Z"
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 1,
    "totalPages": 1
  }
}
```

### 4. Get Single Act (with Sections)
```http
GET /api/acts/:id
```
**Response (200 OK):**
```json
{
  "success": true,
  "data": {
    "id": "27b7de9c-d477-4b71-9257-2e1d71057c72",
    "bearerActId": "18f9d638-4f24-4ba2-985e-6351829e0da1",
    "heading": "Indian Penal Code",
    "act": "Indian Penal Code",
    "year": 1860,
    "sections": [
      {
        "id": "94e82b71-79e5-4f40-a35f-3dcb295ad602",
        "section": "Section 1",
        "chapterNo": 1,
        "chapterName": "Introduction",
        "title": "Title and extent of operation of the Code",
        "description": "This Act shall be called the Indian Penal Code...",
        "metaData": "Chapter I Preliminary",
        "metaDescription": "Indian Penal Code Section 1 title and jurisdiction details.",
        "metaTitle": "Section 1 - Indian Penal Code"
      }
    ]
  }
}
```

### 5. Get Sections Under an Act
```http
GET /api/acts/:id/sections?page=1&limit=20
```
**Response (200 OK):**
```json
{
  "success": true,
  "data": [
    {
      "id": "94e82b71-79e5-4f40-a35f-3dcb295ad602",
      "actId": "27b7de9c-d477-4b71-9257-2e1d71057c72",
      "section": "Section 1",
      "chapterNo": 1,
      "chapterName": "Introduction",
      "title": "Title and extent of operation of the Code",
      "description": "This Act shall be called the Indian Penal Code...",
      "metaData": "Chapter I Preliminary",
      "metaDescription": "Indian Penal Code Section 1 title and jurisdiction details.",
      "metaTitle": "Section 1 - Indian Penal Code",
      "createdAt": "2026-09-23T18:33:00.000Z",
      "updatedAt": "2026-09-23T18:33:00.000Z"
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 1,
    "totalPages": 1
  }
}
```

### 6. Get Single Section
```http
GET /api/sections/:id
```
**Response (200 OK):**
```json
{
  "success": true,
  "data": {
    "id": "94e82b71-79e5-4f40-a35f-3dcb295ad602",
    "actId": "27b7de9c-d477-4b71-9257-2e1d71057c72",
    "section": "Section 1",
    "chapterNo": 1,
    "chapterName": "Introduction",
    "title": "Title and extent of operation of the Code",
    "description": "This Act shall be called the Indian Penal Code...",
    "metaData": "Chapter I Preliminary",
    "metaDescription": "Indian Penal Code Section 1 title and jurisdiction details.",
    "metaTitle": "Section 1 - Indian Penal Code",
    "createdAt": "2026-09-23T18:33:00.000Z",
    "updatedAt": "2026-09-23T18:33:00.000Z"
  }
}
```

---

## 5. Bearer Acts Search API

> **Search Section Ordering Note:**
> - Matching sections are returned in **statutory order** by section/article number (`sectionOrder`), tie-broken deterministically by `createdAt: 'asc', id: 'asc'`.
> - `chapterNo` and `chapterName` are informational metadata. Because chapter numbering restarts inside separate Parts (e.g. Constitution, IBC, Arbitration Act), clients must not sort search results by `chapterNo`.
> - Run `npm run backfill:section-order` to check database order consistency (`-- --apply` to execute updates).

The Bearer Acts module provides **two public search modes** allowing citizens, advocates, and content creators to search legal content across the hierarchy without requiring authentication:

```text
1. Global Search      → Searches across all Bearer Acts, Acts, and Sections/Chapters
2. Act-Specific Search → Searches strictly inside the Sections/Chapters of one selected Act
```

### Key Search Capabilities
- **Public Access**: Completely open and read-only. No JWT token or login required.
- **Database-Level Execution**: Parameterized Prisma / PostgreSQL queries with zero in-memory dumping.
- **Case-Insensitive Matching**: Matches uppercase, lowercase, and mixed-case queries identically (`criminal` = `Criminal` = `CRIMINAL`).
- **Partial Term Search**: Substring matching (`crimin` matches `Criminal`, `proper` matches `property`).
- **Hierarchy Preservation**: Every search result returns its parent chain (`BearerAct` → `Act` → `Section`) so the client immediately knows where the result belongs.
- **Deterministic Result Prioritization**:
  1. `BEARER_ACT` matches (by `name`)
  2. `ACT` matches (by `heading`, `act`, `year`)
  3. `SECTION` matches (by `section`, `chapterName`, `title`, `description`, `metaData`, `metaDescription`, `metaTitle`)
- **Pagination**: Database-level `page` and `limit` support with complete pagination metadata (`page`, `limit`, `total`, `totalPages`).
- **Validation**: Minimum 2 characters required; empty and whitespace-only queries are rejected with HTTP 400.

---

### 1. Global Bearer Act Search
Searches across the entire Bearer Act legal database (Categories, Acts, and Sections).

```http
GET /api/bearer-acts/search?q=<query>&page=1&limit=20
```

#### Query Parameters
| Parameter | Type | Required | Default | Description |
| :--- | :--- | :--- | :--- | :--- |
| `q` | `string` | **Yes** | — | Search term (min 2 non-whitespace characters) |
| `page` | `integer` | No | `1` | Page number (min 1) |
| `limit` | `integer` | No | `20` | Items per page (min 1, max 100) |

#### Search Scope & Fields
- **BearerAct**: `name`
- **Act**: `heading`, `act`, `year`
- **ActSection**: `section`, `chapterNo`, `chapterName`, `title`, `description`, `metaData`, `metaDescription`, `metaTitle`

#### Example Request
```http
GET /api/bearer-acts/search?q=criminal&page=1&limit=20
```

#### Example Response (200 OK)
```json
{
  "success": true,
  "data": [
    {
      "type": "BEARER_ACT",
      "bearerAct": {
        "id": "18f9d638-4f24-4ba2-985e-6351829e0da1",
        "name": "Criminal",
        "createdAt": "2026-09-23T18:30:00.000Z",
        "updatedAt": "2026-09-23T18:30:00.000Z"
      }
    },
    {
      "type": "ACT",
      "bearerAct": {
        "id": "18f9d638-4f24-4ba2-985e-6351829e0da1",
        "name": "Criminal"
      },
      "act": {
        "id": "27b7de9c-d477-4b71-9257-2e1d71057c72",
        "bearerActId": "18f9d638-4f24-4ba2-985e-6351829e0da1",
        "heading": "Indian Penal Code",
        "act": "Indian Penal Code",
        "year": 1860,
        "createdAt": "2026-09-23T18:32:00.000Z",
        "updatedAt": "2026-09-23T18:32:00.000Z"
      }
    },
    {
      "type": "SECTION",
      "bearerAct": {
        "id": "18f9d638-4f24-4ba2-985e-6351829e0da1",
        "name": "Criminal"
      },
      "act": {
        "id": "27b7de9c-d477-4b71-9257-2e1d71057c72",
        "bearerActId": "18f9d638-4f24-4ba2-985e-6351829e0da1",
        "heading": "Indian Penal Code",
        "act": "Indian Penal Code",
        "year": 1860
      },
      "section": {
        "id": "94e82b71-79e5-4f40-a35f-3dcb295ad602",
        "actId": "27b7de9c-d477-4b71-9257-2e1d71057c72",
        "section": "Section 1",
        "chapterNo": 1,
        "chapterName": "Introduction",
        "title": "Title and extent of operation of the Code",
        "description": "This Act shall be called the Indian Penal Code, and shall take effect throughout India.",
        "metaData": "Chapter I Preliminary",
        "metaDescription": "Indian Penal Code Section 1 title and jurisdiction details.",
        "metaTitle": "Section 1 - Indian Penal Code",
        "createdAt": "2026-09-23T18:33:00.000Z",
        "updatedAt": "2026-09-23T18:33:00.000Z"
      }
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 3,
    "totalPages": 1
  }
}
```

---

### 2. Act-Specific Search
Searches strictly within the Sections and Chapters belonging to one specified Act (`WHERE ActSection.actId = :actId`). It never leaks or returns sections from other Acts.

```http
GET /api/acts/:actId/search?q=<query>&page=1&limit=20
```

#### Path Parameters
| Parameter | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `actId` | `string` (UUID) | **Yes** | ID of the target Act |

#### Query Parameters
| Parameter | Type | Required | Default | Description |
| :--- | :--- | :--- | :--- | :--- |
| `q` | `string` | **Yes** | — | Search term (min 2 non-whitespace characters) |
| `page` | `integer` | No | `1` | Page number (min 1) |
| `limit` | `integer` | No | `20` | Items per page (min 1, max 100) |

#### Search Scope & Fields
Searches ONLY within `ActSection` records where `actId = :actId`:
- `section`
- `chapterNo`
- `chapterName`
- `title`
- `description`
- `metaData`
- `metaDescription`
- `metaTitle`

#### Example Request
```http
GET /api/acts/27b7de9c-d477-4b71-9257-2e1d71057c72/search?q=property&page=1&limit=20
```

#### Example Response (200 OK)
```json
{
  "success": true,
  "data": {
    "act": {
      "id": "27b7de9c-d477-4b71-9257-2e1d71057c72",
      "heading": "Indian Penal Code",
      "act": "Indian Penal Code",
      "year": 1860
    },
    "results": [
      {
        "id": "94e82b71-79e5-4f40-a35f-3dcb295ad602",
        "actId": "27b7de9c-d477-4b71-9257-2e1d71057c72",
        "section": "Section 420",
        "chapterNo": 17,
        "chapterName": "Offences Against Property",
        "title": "Cheating and dishonestly inducing delivery of property",
        "description": "Whoever cheats and thereby dishonestly induces the person deceived to deliver any property...",
        "metaData": "property fraud cheating",
        "metaDescription": "Punishment for cheating under IPC",
        "metaTitle": "Section 420 IPC",
        "createdAt": "2026-09-23T18:33:00.000Z",
        "updatedAt": "2026-09-23T18:33:00.000Z"
      }
    ]
  },
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 1,
    "totalPages": 1
  }
}
```

---

### 3. Error Responses

#### Missing or Empty Query (`400 Bad Request`)
```http
GET /api/bearer-acts/search?q=
```
```json
{
  "success": false,
  "message": "Search query is required",
  "errors": [
    {
      "field": "q",
      "message": "Search query is required"
    }
  ]
}
```

#### Query Too Short (`400 Bad Request`)
```http
GET /api/bearer-acts/search?q=a
```
```json
{
  "success": false,
  "message": "Search query must be at least 2 characters",
  "errors": [
    {
      "field": "q",
      "message": "Search query must be at least 2 characters"
    }
  ]
}
```

#### Non-Existent Act ID on Act-Specific Search (`404 Not Found`)
```http
GET /api/acts/00000000-0000-0000-0000-000000000000/search?q=property
```
```json
{
  "success": false,
  "message": "Act not found"
}
```

---

## 6. Postman Testing Guide

### Content Creator Write Tests
1. **Login as Content Creator:**
   - `POST /api/admin/login` with `{"email": "trainee6@techvunex.in", "password": "1234"}`.
   - Save the returned `token`.
2. **Create Bearer Act Category:**
   - `POST /api/admin/bearer-acts` with `type: "BEARER_ACT", operation: "CREATE", data: { "name": "Custom Law Category" }`.
   - Verify `201 Created`.
3. **Create Act under Bearer Act:**
   - `POST /api/admin/bearer-acts` with `type: "ACT", operation: "CREATE", data: { "bearerActId": "<id>", "heading": "Custom Act 2026", "act": "Custom Act", "year": 2026 }`.
   - Verify `201 Created`.
4. **Create Section under Act:**
   - `POST /api/admin/bearer-acts` with `type: "SECTION", operation: "CREATE", data: { "actId": "<actId>", "section": "Section 1", "chapterNo": 1, "chapterName": "Intro", "title": "Overview", "description": "Legal text" }`.
   - Verify `201 Created`.
5. **Update Bearer Act Category:**
   - `POST /api/admin/bearer-acts` with `type: "BEARER_ACT", operation: "UPDATE", data: { "id": "<id>", "name": "Updated Custom Law Category" }`.
   - Verify `200 OK`.
6. **Update Act:**
   - `POST /api/admin/bearer-acts` with `type: "ACT", operation: "UPDATE", data: { "id": "<actId>", "heading": "Updated Act Heading" }`.
   - Verify `200 OK`.
7. **Update Section:**
   - `POST /api/admin/bearer-acts` with `type: "SECTION", operation: "UPDATE", data: { "id": "<sectionId>", "title": "Updated Section Title" }`.
   - Verify `200 OK`.
8. **Try Invalid Parent IDs:**
   - Create Act with invalid `bearerActId` (`"00000000-0000-0000-0000-000000000000"`) -> Verify `404 Not Found`.
   - Create Section with invalid `actId` (`"00000000-0000-0000-0000-000000000000"`) -> Verify `404 Not Found`.
9. **Try Invalid Entity Types:**
   - `POST /api/admin/bearer-acts` with `type: "INVALID_TYPE"` -> Verify `400 Bad Request`.
10. **Try Invalid Operations:**
    - `POST /api/admin/bearer-acts` with `operation: "DELETE"` -> Verify `400 Bad Request`.
11. **Verify Validation Errors:**
    - Omit required `name`, negative `year`, missing required fields -> Verify `400 Bad Request`.

### Public Read Tests (Without Authentication)
12. **Get all Bearer Acts:**
    - `GET /api/bearer-acts` -> Verify `200 OK` without `Authorization` header.
13. **Get single Bearer Act:**
    - `GET /api/bearer-acts/:id` -> Verify `200 OK` and related `acts` array.
14. **Get Acts under Bearer Act:**
    - `GET /api/bearer-acts/:id/acts` -> Verify `200 OK` and paginated acts.
15. **Get single Act:**
    - `GET /api/acts/:id` -> Verify `200 OK` and related `sections` array.
16. **Get Sections under Act:**
    - `GET /api/acts/:id/sections` -> Verify `200 OK` and paginated sections.
17. **Get single Section:**
    - `GET /api/sections/:id` -> Verify `200 OK`.

### Global Search Tests
18. **Search by Bearer Act name:**
    - `GET /api/bearer-acts/search?q=Criminal` -> Returns matching Bearer Act entity with `type: "BEARER_ACT"`.
19. **Search by partial Bearer Act name:**
    - `GET /api/bearer-acts/search?q=crimin` -> Matches `Criminal` category.
20. **Search by Act heading / name / year:**
    - `GET /api/bearer-acts/search?q=Penal` -> Returns matching Act with `type: "ACT"` and parent `bearerAct`.
    - `GET /api/bearer-acts/search?q=1860` -> Returns matching Act by year.
21. **Search by Section number / chapter / title / description / metadata:**
    - `GET /api/bearer-acts/search?q=Section%201` -> Matches Section with `type: "SECTION"` and full parent chain.
    - `GET /api/bearer-acts/search?q=Introduction` -> Matches Chapter name.
    - `GET /api/bearer-acts/search?q=extent` -> Matches Section title.
    - `GET /api/bearer-acts/search?q=throughout` -> Matches Section description.
22. **Verify Case-Insensitivity & Pagination:**
    - `GET /api/bearer-acts/search?q=CRIMINAL` returns identical results to `q=criminal`.
    - `GET /api/bearer-acts/search?q=criminal&page=1&limit=2` returns paginated slice with `totalPages`.
23. **Verify Empty and Short Query Rejections:**
    - `GET /api/bearer-acts/search?q=` -> Returns `400 Bad Request` (`Search query is required`).
    - `GET /api/bearer-acts/search?q=a` -> Returns `400 Bad Request` (`Search query must be at least 2 characters`).

### Act-Specific Search Tests
24. **Search Sections inside specific Act & verify Act isolation:**
    - `GET /api/acts/:actId/search?q=property` -> Returns only sections belonging to `:actId`.
    - Confirm sections from other Acts are never returned.
    - `GET /api/acts/00000000-0000-0000-0000-000000000000/search?q=property` -> Returns `404 Not Found` (`Act not found`).

### Authorization Verification
25. **Public Access Verification:**
    - Perform both global search `GET /api/bearer-acts/search?q=...` and act-specific search `GET /api/acts/:actId/search?q=...` without any `Authorization` header.
    - Confirm both endpoints execute publicly and return HTTP 200 responses.

---

## 40. Feedback APIs – User, Advocate & Admin

### Feature Overview
The Feedback feature allows authenticated **Users** and **Advocates** to submit feedback regarding their experience on the VakeelSetu platform. The submitter's name and phone number are automatically populated from their authenticated profile in the database, requiring them to supply only the feedback description.

Platform administrators can review submitted feedbacks in reverse chronological order (latest first) with pagination support, filter by `userType` (`USER` or `ADVOCATE`), and delete individual feedback entries.

---

### Endpoints Matrix

| Role | Method | Endpoint | Description | Auth Required |
| :--- | :--- | :--- | :--- | :--- |
| **User** | `POST` | `/api/user/feedback` *(or `/api/feedback`)* | Submit user feedback | `USER` JWT Token |
| **Advocate** | `POST` | `/api/advocate/feedback` *(or `/api/feedback`)* | Submit advocate feedback | `ADVOCATE` JWT Token |
| **Admin** | `GET` | `/api/admin/feedback` | Retrieve submitted feedback list (paginated, latest first, optional `userType` filter) | `ADMIN` JWT Token |
| **Admin** | `DELETE` | `/api/admin/feedback/:id` | Delete feedback entry by ID | `ADMIN` JWT Token |

---

### Request Headers

#### For User Endpoints
```http
Content-Type: application/json
Authorization: Bearer <USER_JWT_TOKEN>
```
*(Or send `auth_token` cookie via browser/Axios with credentials enabled)*

#### For Advocate Endpoints
```http
Content-Type: application/json
Authorization: Bearer <ADVOCATE_JWT_TOKEN>
```
*(Or send `auth_token` cookie via browser/Axios with credentials enabled)*

#### For Admin Endpoints
```http
Content-Type: application/json
Authorization: Bearer <ADMIN_JWT_TOKEN>
```
*(Or send `auth_token` cookie via browser/Axios with credentials enabled)*

---

### 1. User API: Submit Feedback

#### Endpoint
`POST /api/user/feedback` *(alias: `POST /api/feedback`)*

#### Authentication
- **Role:** `USER`
- **Mechanism:** JWT cookie (`auth_token`) or `Authorization: Bearer <token>` header.

#### Request Body
```json
{
  "description": "The legal consultation service is very smooth and intuitive to use."
}
```

#### Validation Rules (Zod)
- `description`: String, required, trimmed, min 3 characters, max 2000 characters.

#### Successful Response (`201 Created`)
```json
{
  "success": true,
  "message": "Feedback submitted successfully",
  "data": {
    "id": "1c5b1219-0444-4008-9a69-5703bb7ffa65",
    "name": "Shivam Singh",
    "phone": "9876543210",
    "description": "The legal consultation service is very smooth and intuitive to use.",
    "userType": "USER",
    "userId": "84c53adf-49b7-4483-9c79-925270906397",
    "advocateId": null,
    "createdAt": "2026-09-30T06:28:03.705Z",
    "updatedAt": "2026-09-30T06:28:03.705Z"
  }
}
```

#### Error Responses

- **401 Unauthorized (No token provided):**
  ```json
  {
    "success": false,
    "message": "Authentication required. Please login."
  }
  ```

- **400 Bad Request (Validation failed):**
  ```json
  {
    "success": false,
    "message": "Description must be at least 3 characters long.",
    "errors": [
      {
        "field": "description",
        "message": "Description must be at least 3 characters long."
      }
    ]
  }
  ```

---

### 2. Advocate API: Submit Feedback

#### Endpoint
`POST /api/advocate/feedback` *(alias: `POST /api/feedback`)*

#### Authentication
- **Role:** `ADVOCATE`
- **Mechanism:** JWT cookie (`auth_token`) or `Authorization: Bearer <token>` header.

#### Request Body
```json
{
  "description": "The client scheduling and appointment workflow is well integrated."
}
```

#### Validation Rules (Zod)
- `description`: String, required, trimmed, min 3 characters, max 2000 characters.

#### Successful Response (`201 Created`)
```json
{
  "success": true,
  "message": "Feedback submitted successfully",
  "data": {
    "id": "2b6c2320-1555-5119-0b70-6814cc8ggb76",
    "name": "Adv. Rajesh Sharma",
    "phone": "9876543211",
    "description": "The client scheduling and appointment workflow is well integrated.",
    "userType": "ADVOCATE",
    "userId": null,
    "advocateId": "95d64bef-50c8-4594-0d80-036381017408",
    "createdAt": "2026-11-03T10:15:00.000Z",
    "updatedAt": "2026-11-03T10:15:00.000Z"
  }
}
```

#### Error Responses

- **401 Unauthorized (No token provided):**
  ```json
  {
    "success": false,
    "message": "Authentication required. Please login."
  }
  ```

- **403 Forbidden (Non-advocate calling advocate endpoint):**
  ```json
  {
    "success": false,
    "message": "Access forbidden. Insufficient permissions."
  }
  ```

---

### 3. Admin API: View Feedback

#### Endpoint
`GET /api/admin/feedback`

#### Query Parameters
| Parameter | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `page` | Integer | `1` | Page number (min 1) |
| `limit` | Integer | `10` | Items per page (min 1, max 100) |
| `userType` | String | *None* | Optional filter: `USER` or `ADVOCATE` |

#### Authentication
- **Role:** `ADMIN` only
- **Mechanism:** JWT cookie (`auth_token`) or `Authorization: Bearer <token>` header.

#### Successful Response (`200 OK`)
```json
{
  "success": true,
  "data": [
    {
      "id": "2b6c2320-1555-5119-0b70-6814cc8ggb76",
      "name": "Adv. Rajesh Sharma",
      "phone": "9876543211",
      "description": "The client scheduling and appointment workflow is well integrated.",
      "userType": "ADVOCATE",
      "userId": null,
      "advocateId": "95d64bef-50c8-4594-0d80-036381017408",
      "createdAt": "2026-11-03T10:15:00.000Z",
      "updatedAt": "2026-11-03T10:15:00.000Z"
    },
    {
      "id": "1c5b1219-0444-4008-9a69-5703bb7ffa65",
      "name": "Shivam Singh",
      "phone": "9876543210",
      "description": "The legal consultation service is very smooth and intuitive to use.",
      "userType": "USER",
      "userId": "84c53adf-49b7-4483-9c79-925270906397",
      "advocateId": null,
      "createdAt": "2026-09-30T06:28:03.705Z",
      "updatedAt": "2026-09-30T06:28:03.705Z"
    }
  ],
  "pagination": {
    "total": 2,
    "page": 1,
    "limit": 10,
    "totalPages": 1
  }
}
```

#### Error Responses

- **401 Unauthorized (No token provided):**
  ```json
  {
    "success": false,
    "message": "Authentication required. Please login."
  }
  ```

- **403 Forbidden (Non-admin attempt):**
  ```json
  {
    "success": false,
    "message": "Access forbidden. Insufficient permissions."
  }
  ```

---

### 4. Admin API: Delete Feedback

#### Endpoint
`DELETE /api/admin/feedback/:id`

#### Authentication
- **Role:** `ADMIN` only
- **Mechanism:** JWT cookie (`auth_token`) or `Authorization: Bearer <token>` header.

#### Path Parameters
- `id`: Feedback UUID to delete.

#### Successful Response (`200 OK`)
```json
{
  "success": true,
  "message": "Feedback deleted successfully",
  "data": {
    "id": "1c5b1219-0444-4008-9a69-5703bb7ffa65",
    "name": "Shivam Singh",
    "phone": "9876543210",
    "description": "The legal consultation service is very smooth and intuitive to use.",
    "userType": "USER",
    "userId": "84c53adf-49b7-4483-9c79-925270906397",
    "advocateId": null,
    "createdAt": "2026-09-30T06:28:03.705Z",
    "updatedAt": "2026-09-30T06:28:03.705Z"
  }
}
```

#### Error Responses

- **404 Not Found (Feedback does not exist):**
  ```json
  {
    "success": false,
    "message": "Feedback not found."
  }
  ```

- **403 Forbidden (Non-admin attempt):**
  ```json
  {
    "success": false,
    "message": "Access forbidden. Insufficient permissions."
  }
  ```

---

### Step-by-Step Postman Testing Instructions

#### Prerequisites
1. Ensure the server is running on `http://localhost:5000`.
2. Prepare a User account, an Advocate account, and an Admin account.

---

#### Scenario 1: Logged-in User Submits Feedback Successfully
1. **Authenticate as User:**
   - Call `POST http://localhost:5000/api/auth/user/login/verify-otp` (or verify phone/email OTP).
   - Copy the returned token (or allow Postman cookies).
2. **Submit Feedback:**
   - **Method:** `POST`
   - **URL:** `http://localhost:5000/api/user/feedback` *(or `/api/feedback`)*
   - **Headers:**
     - `Authorization: Bearer <USER_TOKEN>`
     - `Content-Type: application/json`
   - **Body (raw JSON):**
     ```json
     {
       "description": "The legal service advice received was extremely professional."
     }
     ```
3. **Verify Response:**
   - Status code is `201 Created`.
   - `userType` is `"USER"`.
   - `name` and `phone` match the authenticated user's profile.
   - `userId` matches the logged-in user, `advocateId` is `null`.

---

#### Scenario 2: Logged-in Advocate Submits Feedback Successfully
1. **Authenticate as Advocate:**
   - Call `POST http://localhost:5000/api/auth/advocate/login` with email and password.
   - Copy the returned token (or allow Postman cookies).
2. **Submit Feedback:**
   - **Method:** `POST`
   - **URL:** `http://localhost:5000/api/advocate/feedback` *(or `/api/feedback`)*
   - **Headers:**
     - `Authorization: Bearer <ADVOCATE_TOKEN>`
     - `Content-Type: application/json`
   - **Body (raw JSON):**
     ```json
     {
       "description": "Great platform to manage client legal consultations efficiently."
     }
     ```
3. **Verify Response:**
   - Status code is `201 Created`.
   - `userType` is `"ADVOCATE"`.
   - `name` and `phone` match the authenticated advocate's profile.
   - `advocateId` matches the logged-in advocate, `userId` is `null`.

---

#### Scenario 3: Unauthenticated User / Advocate Cannot Submit Feedback
1. **Make Request without Token:**
   - **Method:** `POST`
   - **URL:** `http://localhost:5000/api/feedback`
   - **Headers:** `Content-Type: application/json` (no `Authorization` header and no cookie)
   - **Body (raw JSON):**
     ```json
     {
       "description": "Unauthenticated test submission"
     }
     ```
2. **Verify Response:**
   - Status code is `401 Unauthorized`.
   - Response message: `"Authentication required. Please login."`.

---

#### Scenario 4: Admin Retrieves All Feedback (with optional filter)
1. **Authenticate as Admin:**
   - Call `POST http://localhost:5000/api/admin/login` with email and password.
   - Copy the returned token.
2. **Fetch Feedback List (All):**
   - **Method:** `GET`
   - **URL:** `http://localhost:5000/api/admin/feedback?page=1&limit=10`
   - **Headers:**
     - `Authorization: Bearer <ADMIN_TOKEN>`
   - Verify: Status code `200 OK`, feedbacks list contains `userType` badge data (`USER` and `ADVOCATE`).
3. **Fetch Advocate Feedbacks Only:**
   - **Method:** `GET`
   - **URL:** `http://localhost:5000/api/admin/feedback?page=1&limit=10&userType=ADVOCATE`
   - **Headers:** `Authorization: Bearer <ADMIN_TOKEN>`
   - Verify: Only feedbacks with `userType === "ADVOCATE"` are returned.

---

#### Scenario 5: Normal User or Advocate Cannot Access Admin Feedback APIs
1. **Attempt Admin List as Normal User or Advocate:**
   - **Method:** `GET`
   - **URL:** `http://localhost:5000/api/admin/feedback`
   - **Headers:** `Authorization: Bearer <USER_TOKEN_OR_ADVOCATE_TOKEN>`
2. **Verify Response:**
   - Status code is `403 Forbidden`.
   - Response message: `"Access forbidden. Insufficient permissions."`.

---

#### Scenario 6: Admin Deletes Feedback Successfully
1. **Delete Feedback Entry:**
   - **Method:** `DELETE`
   - **URL:** `http://localhost:5000/api/admin/feedback/<FEEDBACK_ID>`
   - **Headers:** `Authorization: Bearer <ADMIN_TOKEN>`
2. **Verify Response:**
   - Status code is `200 OK`.
   - Response message: `"Feedback deleted successfully"`.

---

#### Scenario 7: Deleting a Non-Existent Feedback ID Returns 404
1. **Delete with Invalid ID:**
   - **Method:** `DELETE`
   - **URL:** `http://localhost:5000/api/admin/feedback/00000000-0000-0000-0000-000000000000`
   - **Headers:** `Authorization: Bearer <ADMIN_TOKEN>`
2. **Verify Response:**
   - Status code is `404 Not Found`.
   - Response message: `"Feedback not found."`.

---

## 41. Bearer Act PDF Management APIs

### Feature Overview
The Bearer Act PDF Management system allows multiple PDF files (such as bare act texts, amendments, schedules, or reference judgments) to be attached to individual Acts under the Bearer Act hierarchy.

Key capabilities:
1. **Multi-PDF Association with Display Names**: Multiple PDFs can be attached to a single Act, each assigned a mandatory **`displayName`** (e.g. "Full Bare Act Text (English)", "Amendment Act 2026").
2. **Local Storage**: PDFs are securely stored in a dedicated local directory (`uploads/acts/` by default or configured via `ACT_PDF_UPLOAD_DIR`). File metadata (filename, display name, relative file path, size, MIME type, timestamps) is persisted in PostgreSQL via Prisma.
3. **Content Creator Uploads**: Authenticated Content Creators can upload one or multiple PDFs in a single request with validation on `displayName`, MIME type (`application/pdf`), `.pdf` file extension, and file size limits (default 50MB).
4. **Predefined PDF Support**: Local PDF files placed in `uploads/acts/` can be linked to their corresponding Acts without duplicating attachments.
5. **Public Access**: Anyone can view inline or download attached PDFs and query Act PDF metadata without authentication.

---

### Endpoints Matrix

| Role | Method | Endpoint | Description | Auth Required |
| :--- | :--- | :--- | :--- | :--- |
| **Content Creator** | `POST` | `/api/admin/acts/:actId/pdfs` | Upload PDF(s) with `displayName` against an Act | `CONTENT_CREATOR` JWT / Cookie |
| **Content Creator** | `POST` | `/api/admin/acts/pdfs` | Upload PDF(s) with `displayName` (actId in body/query) | `CONTENT_CREATOR` JWT / Cookie |
| **Content Creator** | `POST` | `/api/admin/acts/:actId/predefined-pdfs` | Associate predefined local PDF to Act | `CONTENT_CREATOR` JWT / Cookie |
| **Content Creator** | `POST` | `/api/admin/acts/predefined-pdfs/sync` | Auto-sync all predefined PDFs in folder | `CONTENT_CREATOR` JWT / Cookie |
| **Content Creator** | `DELETE` | `/api/admin/acts/pdfs/:id` | Delete a PDF attachment record | `CONTENT_CREATOR` JWT / Cookie |
| **Public** | `GET` | `/api/acts/:actId/pdfs` | Retrieve all PDFs attached to an Act (with display names) | None (Public) |
| **Public** | `GET` | `/api/acts/pdfs/:id` | Retrieve single PDF metadata (with display name) | None (Public) |
| **Public** | `GET` | `/api/acts/pdfs/:id/view` | View PDF inline in browser | None (Public) |
| **Public** | `GET` | `/api/acts/pdfs/:id/download` | Download PDF file attachment | None (Public) |

---

### Postman Upload Instructions (`multipart/form-data`)

To upload PDFs using Postman:

1. **Set Request Method & URL:**
   - Method: `POST`
   - URL: `http://localhost:5000/api/admin/acts/<ACT_ID>/pdfs` (Replace `<ACT_ID>` with the Act UUID)
2. **Set Authentication Headers:**
   - Under the **Headers** tab, add:
     - Key: `Authorization`
     - Value: `Bearer <CONTENT_CREATOR_JWT_TOKEN>`
   - *(Do NOT manually set `Content-Type: multipart/form-data`; Postman will automatically set the header with the correct boundary)*.
3. **Configure Request Body:**
   - Under the **Body** tab, select **form-data**.
   - Add Field 1 (Text):
     - Key: `displayName` (Type: Text)
     - Value: `Official Bare Act Text (English)`
   - Add Field 2 (File):
     - Key: `pdf` (or `pdfs` / `files`)
     - Change Key type dropdown from **Text** to **File**.
     - In the Value column, click **Select Files** and choose one or multiple `.pdf` files.
4. **Send Request:**
   - Click **Send**.
   - You will receive a `201 Created` response with the uploaded PDF details (including `displayName`) and direct URLs for viewing and downloading.


### Request & Response Examples

#### 1. Upload PDF with Display Name for an Act
- **Method:** `POST`
- **URL:** `/api/admin/acts/27b7de9c-d477-4b71-9257-2e1d71057c72/pdfs`
- **Headers:**
  - `Authorization: Bearer <CONTENT_CREATOR_TOKEN>`
- **Body (`form-data`):**
  - `displayName`: `The Code of Civil Procedure, 1908 (Full Text)` (Text, Required)
  - `pdf`: `The_Code_of_Civil_Procedure_1908.pdf` (File)

**Response (201 Created):**
```json
{
  "success": true,
  "message": "1 PDF(s) uploaded successfully",
  "act": {
    "id": "27b7de9c-d477-4b71-9257-2e1d71057c72",
    "heading": "THE CODE OF CIVIL PROCEDURE, 1908",
    "act": "THE CODE OF CIVIL PROCEDURE, 1908",
    "year": 1908
  },
  "data": [
    {
      "id": "e4a5d8b3-6c83-4702-8f64-96429f45d1a2",
      "actId": "27b7de9c-d477-4b71-9257-2e1d71057c72",
      "displayName": "The Code of Civil Procedure, 1908 (Full Text)",
      "fileName": "The_Code_of_Civil_Procedure_1908.pdf",
      "filePath": "uploads/acts/The_Code_of_Civil_Procedure_1908-1727764981234-892147123.pdf",
      "fileSize": 1425890,
      "mimeType": "application/pdf",
      "createdAt": "2026-10-01T12:00:00.000Z",
      "updatedAt": "2026-10-01T12:00:00.000Z",
      "viewUrl": "http://localhost:5000/api/acts/pdfs/e4a5d8b3-6c83-4702-8f64-96429f45d1a2/view",
      "downloadUrl": "http://localhost:5000/api/acts/pdfs/e4a5d8b3-6c83-4702-8f64-96429f45d1a2/download"
    }
  ]
}
```

---

#### 2. Retrieve All PDFs for an Act
- **Method:** `GET`
- **URL:** `/api/acts/27b7de9c-d477-4b71-9257-2e1d71057c72/pdfs`
- **Headers:** None required

**Response (200 OK):**
```json
{
  "success": true,
  "act": {
    "id": "27b7de9c-d477-4b71-9257-2e1d71057c72",
    "heading": "THE CODE OF CIVIL PROCEDURE, 1908",
    "act": "THE CODE OF CIVIL PROCEDURE, 1908",
    "year": 1908
  },
  "data": [
    {
      "id": "e4a5d8b3-6c83-4702-8f64-96429f45d1a2",
      "actId": "27b7de9c-d477-4b71-9257-2e1d71057c72",
      "displayName": "The Code of Civil Procedure, 1908 (Full Text)",
      "fileName": "The_Code_of_Civil_Procedure_1908.pdf",
      "filePath": "uploads/acts/The_Code_of_Civil_Procedure_1908-1727764981234-892147123.pdf",
      "fileSize": 1425890,
      "mimeType": "application/pdf",
      "createdAt": "2026-10-01T12:00:00.000Z",
      "updatedAt": "2026-10-01T12:00:00.000Z",
      "viewUrl": "http://localhost:5000/api/acts/pdfs/e4a5d8b3-6c83-4702-8f64-96429f45d1a2/view",
      "downloadUrl": "http://localhost:5000/api/acts/pdfs/e4a5d8b3-6c83-4702-8f64-96429f45d1a2/download"
    }
  ],
  "count": 1
}
```

---

#### 3. Retrieve Single PDF Details
- **Method:** `GET`
- **URL:** `/api/acts/pdfs/e4a5d8b3-6c83-4702-8f64-96429f45d1a2`
- **Headers:** None required

**Response (200 OK):**
```json
{
  "success": true,
  "data": {
    "id": "e4a5d8b3-6c83-4702-8f64-96429f45d1a2",
    "actId": "27b7de9c-d477-4b71-9257-2e1d71057c72",
    "displayName": "The Code of Civil Procedure, 1908 (Full Text)",
    "fileName": "The_Code_of_Civil_Procedure_1908.pdf",
    "filePath": "uploads/acts/The_Code_of_Civil_Procedure_1908-1727764981234-892147123.pdf",
    "fileSize": 1425890,
    "mimeType": "application/pdf",
    "createdAt": "2026-10-01T12:00:00.000Z",
    "updatedAt": "2026-10-01T12:00:00.000Z",
    "viewUrl": "http://localhost:5000/api/acts/pdfs/e4a5d8b3-6c83-4702-8f64-96429f45d1a2/view",
    "downloadUrl": "http://localhost:5000/api/acts/pdfs/e4a5d8b3-6c83-4702-8f64-96429f45d1a2/download",
    "act": {
      "id": "27b7de9c-d477-4b71-9257-2e1d71057c72",
      "bearerActId": "18f9d638-4f24-4ba2-985e-6351829e0da1",
      "heading": "THE CODE OF CIVIL PROCEDURE, 1908",
      "act": "THE CODE OF CIVIL PROCEDURE, 1908",
      "year": 1908
    }
  }
}
```

---

#### 4. View PDF (Inline)
- **Method:** `GET`
- **URL:** `/api/acts/pdfs/:id/view` (or `/api/pdfs/:id/view`)
- **Headers:** None required
- **Response:**
  - Status: `200 OK`
  - `Content-Type: application/pdf`
  - `Content-Disposition: inline; filename="The_Code_of_Civil_Procedure_1908.pdf"`
  - Body: Binary stream rendered directly inside browser / PDF viewer.

---

#### 5. Download PDF (Attachment)
- **Method:** `GET`
- **URL:** `/api/acts/pdfs/:id/download` (or `/api/pdfs/:id/download`)
- **Headers:** None required
- **Response:**
  - Status: `200 OK`
  - `Content-Type: application/pdf`
  - `Content-Disposition: attachment; filename="The_Code_of_Civil_Procedure_1908.pdf"`
  - Body: Binary file download prompted by the browser.

---

#### 6. Attach Predefined Local PDF
- **Method:** `POST`
- **URL:** `/api/admin/acts/:actId/predefined-pdfs`
- **Headers:**
  - `Authorization: Bearer <CONTENT_CREATOR_TOKEN>`
  - `Content-Type: application/json`
- **Request Body:**
```json
{
  "displayName": "The Code of Civil Procedure 1908 Reference Copy",
  "fileName": "the_code_of_civil_procedure_1908.pdf"
}
```
**Response (201 Created for new, 200 OK for duplicate):**
```json
{
  "success": true,
  "message": "Predefined PDF attached successfully",
  "isDuplicate": false,
  "data": {
    "id": "8b17ce21-12ef-45ca-b3a1-9a72d45c1109",
    "actId": "27b7de9c-d477-4b71-9257-2e1d71057c72",
    "displayName": "The Code of Civil Procedure 1908 Reference Copy",
    "fileName": "the_code_of_civil_procedure_1908.pdf",
    "filePath": "uploads/acts/the_code_of_civil_procedure_1908.pdf",
    "fileSize": 1425890,
    "mimeType": "application/pdf",
    "createdAt": "2026-10-01T12:00:00.000Z",
    "updatedAt": "2026-10-01T12:00:00.000Z",
    "viewUrl": "http://localhost:5000/api/acts/pdfs/8b17ce21-12ef-45ca-b3a1-9a72d45c1109/view",
    "downloadUrl": "http://localhost:5000/api/acts/pdfs/8b17ce21-12ef-45ca-b3a1-9a72d45c1109/download"
  }
}
```

---

#### 7. Delete PDF Attachment
- **Method:** `DELETE`
- **URL:** `/api/admin/acts/pdfs/:id`
- **Headers:**
  - `Authorization: Bearer <CONTENT_CREATOR_TOKEN>`

**Response (200 OK):**
```json
{
  "success": true,
  "message": "PDF attachment deleted successfully"
}
```

---

### Error Handling & Status Codes

| Status Code | Scenario | Example Response |
| :--- | :--- | :--- |
| `400 Bad Request` | Missing or empty `displayName` | `{"success": false, "message": "displayName is required"}` |
| `400 Bad Request` | Upload file format is not `.pdf` | `{"success": false, "message": "Invalid file type. Only PDF files with .pdf extension are allowed."}` |
| `400 Bad Request` | No files attached in request | `{"success": false, "message": "No PDF files uploaded. Please attach at least one PDF file."}` |
| `400 Bad Request` | File size exceeds max limit (50MB) | `{"success": false, "message": "File size exceeds the allowed limit of 50MB."}` |
| `401 Unauthorized` | Missing authentication token | `{"success": false, "message": "Authentication required. Please login."}` |
| `403 Forbidden` | Non-content-creator role (`USER`/`ADVOCATE`) | `{"success": false, "message": "Access forbidden. Content Creator role required."}` |
| `404 Not Found` | Act ID does not exist | `{"success": false, "message": "Act not found"}` |
| `404 Not Found` | PDF attachment ID does not exist | `{"success": false, "message": "PDF attachment not found"}` |
| `404 Not Found` | PDF physical file missing on disk | `{"success": false, "message": "PDF file not found on disk"}` |

---

### 41.1 Direct PDF Acts & Hybrid Bare Acts Architecture (Postman & Frontend Integration Guide)

> [!NOTE]
> **Architecture Update**: Certain major enactments (such as the **Constitution of India**, **Arbitration & Conciliation Act 1996**, and **Insolvency & Bankruptcy Code 2016**) are distributed in **Direct PDF Mode**. In this mode, textual sections are kept empty (`sections: []`), and official Bare Act PDFs are directly attached (`pdfs: [...]`) for instant high-fidelity reading and download.

#### 1. Configured Direct PDF Acts (Ready for Testing)

| Act Name | Year | Act UUID | Category (Bearer Act) | Status |
| :--- | :--- | :--- | :--- | :--- |
| **CONSTITUTION OF INDIA** | 1950 | `c19a63d7-f0f4-46b7-8432-266bbfc8c867` | Constitutional Law | `sections: []`, `pdfs: 2` (Full Bare Act + Schedules) |
| **ARBITRATION AND CONCILIATION ACT, 1996** | 1996 | `2be54269-7ad5-4a6c-bf71-057565598e76` | Arbitration & Alternative Dispute Resolution (ADR) | `sections: []`, `pdfs: 2` (Full Bare Act + Schedules) |
| **THE INSOLVENCY AND BANKRUPTCY CODE, 2016** | 2016 | `0a6607a7-7698-428c-819b-1a6aed86e99a` | Insolvency, Banking, & Debt Recovery | `sections: []`, `pdfs: 2` (Full Bare Act + Schedules) |

---

#### 2. Postman Quick-Test Collection

##### Test 1: Fetch Act Details (Verify Empty Sections & Attached PDFs)
- **Method:** `GET`
- **URL:** `http://localhost:5000/api/acts/c19a63d7-f0f4-46b7-8432-266bbfc8c867`
- **Headers:** None (Public Endpoint)
- **Expected Status:** `200 OK`
- **Expected Response:**
```json
{
  "success": true,
  "data": {
    "id": "c19a63d7-f0f4-46b7-8432-266bbfc8c867",
    "bearerActId": "c1121e0a-34de-4de4-97dc-77544d641761",
    "heading": "CONSTITUTION OF INDIA",
    "act": "CONSTITUTION OF INDIA",
    "year": 1950,
    "sections": [],
    "pdfs": [
      {
        "id": "28daae8e-92f6-4dd7-9822-848f9d4e8aa3",
        "actId": "c19a63d7-f0f4-46b7-8432-266bbfc8c867",
        "displayName": "Constitution of India",
        "fileName": "constitution_of_india.pdf",
        "fileSize": 2413611,
        "mimeType": "application/pdf"
      },
      {
        "id": "e5b7532c-b8b0-4819-a0f9-251de22589b9",
        "actId": "c19a63d7-f0f4-46b7-8432-266bbfc8c867",
        "displayName": "Constitution of India Schedules",
        "fileName": "constitution of India sechdules .pdf",
        "fileSize": 862982,
        "mimeType": "application/pdf"
      }
    ]
  }
}
```

##### Test 2: Fetch Act PDFs with View & Download URLs
- **Method:** `GET`
- **URL:** `http://localhost:5000/api/acts/c19a63d7-f0f4-46b7-8432-266bbfc8c867/pdfs`
- **Headers:** None (Public Endpoint)
- **Expected Status:** `200 OK`
- **Expected Response:**
```json
{
  "success": true,
  "act": {
    "id": "c19a63d7-f0f4-46b7-8432-266bbfc8c867",
    "heading": "CONSTITUTION OF INDIA",
    "act": "CONSTITUTION OF INDIA",
    "year": 1950
  },
  "data": [
    {
      "id": "28daae8e-92f6-4dd7-9822-848f9d4e8aa3",
      "displayName": "Constitution of India",
      "fileName": "constitution_of_india.pdf",
      "fileSize": 2413611,
      "mimeType": "application/pdf",
      "viewUrl": "http://localhost:5000/api/acts/pdfs/28daae8e-92f6-4dd7-9822-848f9d4e8aa3/view",
      "downloadUrl": "http://localhost:5000/api/acts/pdfs/28daae8e-92f6-4dd7-9822-848f9d4e8aa3/download"
    }
  ],
  "count": 2
}
```

##### Test 3: Inline PDF Viewing (Stream in Postman / Browser)
- **Method:** `GET`
- **URL:** `http://localhost:5000/api/acts/pdfs/28daae8e-92f6-4dd7-9822-848f9d4e8aa3/view`
- **Expected Status:** `200 OK`
- **Response Headers:**
  - `Content-Type: application/pdf`
  - `Content-Disposition: inline; filename="constitution_of_india.pdf"`
- **Body:** Binary PDF byte stream. In Postman, clicking "Preview" or opening the URL in a browser renders the PDF document directly.

##### Test 4: Direct Attachment Download
- **Method:** `GET`
- **URL:** `http://localhost:5000/api/acts/pdfs/28daae8e-92f6-4dd7-9822-848f9d4e8aa3/download`
- **Expected Status:** `200 OK`
- **Response Headers:**
  - `Content-Disposition: attachment; filename="constitution_of_india.pdf"`
- **Body:** Triggers automatic browser file save dialog.

##### Test 5: Verify Sections Graceful Empty State
- **Method:** `GET`
- **URL:** `http://localhost:5000/api/acts/c19a63d7-f0f4-46b7-8432-266bbfc8c867/sections`
- **Expected Status:** `200 OK`
- **Expected Response:**
```json
{
  "success": true,
  "data": [],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 0,
    "totalPages": 1
  }
}
```

---

#### 3. Frontend Developer Implementation Guide

The frontend client must handle 3 display modes dynamically based on the returned payload:

```text
┌─────────────────────────────────────────────────────────────────┐
│                     Act Detail Route Logic                      │
├────────────────────────────────┬────────────────────────────────┤
│ Condition                      │ UI Presentation                │
├────────────────────────────────┼────────────────────────────────┤
│ sections === 0 && pdfs > 0     │ Direct Embedded PDF Viewer     │
│ sections > 0 && pdfs > 0       │ Hybrid Mode: Sections + PDF CTA│
│ sections > 0 && pdfs === 0     │ Section-by-Section Text View   │
└────────────────────────────────┴────────────────────────────────┘
```

##### React / Next.js Component Example:
```jsx
import React, { useState } from 'react';

export default function ActViewer({ act }) {
  const hasSections = act.sections && act.sections.length > 0;
  const hasPdfs = act.pdfs && act.pdfs.length > 0;
  const [selectedPdfIndex, setSelectedPdfIndex] = useState(0);

  // 1. Direct PDF-Only Act (e.g., Constitution of India)
  if (!hasSections && hasPdfs) {
    const activePdf = act.pdfs[selectedPdfIndex];
    return (
      <div className="pdf-act-container">
        <div className="pdf-header flex items-center justify-between p-4 bg-gray-50 border-b">
          <div>
            <h1 className="text-xl font-bold">{act.heading}</h1>
            <p className="text-sm text-gray-500">Official Bare Act Document</p>
          </div>
          <div className="actions flex gap-2">
            {act.pdfs.length > 1 && (
              <select
                value={selectedPdfIndex}
                onChange={(e) => setSelectedPdfIndex(Number(e.target.value))}
                className="px-3 py-1.5 border rounded-md"
              >
                {act.pdfs.map((p, idx) => (
                  <option key={p.id} value={idx}>{p.displayName}</option>
                ))}
              </select>
            )}
            <a
              href={`${process.env.NEXT_PUBLIC_API_URL}/api/acts/pdfs/${activePdf.id}/download`}
              className="px-4 py-2 bg-blue-600 text-white rounded-md text-sm font-medium hover:bg-blue-700"
              download
            >
              Download PDF
            </a>
          </div>
        </div>

        {/* Embedded PDF Viewer */}
        <div className="pdf-viewer-frame h-[80vh] w-full">
          <iframe
            src={`${process.env.NEXT_PUBLIC_API_URL}/api/acts/pdfs/${activePdf.id}/view`}
            title={activePdf.displayName}
            className="w-full h-full border-0"
          />
        </div>
      </div>
    );
  }

  // 2. Hybrid Act or Standard Sections View
  return (
    <div className="standard-act-container">
      {hasPdfs && (
        <div className="official-pdf-banner bg-amber-50 border border-amber-200 p-3 rounded mb-4 flex justify-between items-center">
          <span>Official Bare Act PDF available for download</span>
          <a
            href={`${process.env.NEXT_PUBLIC_API_URL}/api/acts/pdfs/${act.pdfs[0].id}/download`}
            className="text-sm text-blue-600 underline font-semibold"
          >
            Download {act.pdfs[0].displayName}
          </a>
        </div>
      )}

      {/* Render sections list */}
      <div className="sections-list">
        {act.sections.map((section) => (
          <div key={section.id} className="section-item p-3 border-b">
            <h3 className="font-semibold">{section.section} - {section.title}</h3>
            <p className="text-gray-700 mt-1">{section.description}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
```

##### Flutter / React Native App Logic:
- If `act.sections.isEmpty && act.pdfs.isNotEmpty`:
  - Directly push the `PdfViewScreen(url: '$baseUrl/api/acts/pdfs/${act.pdfs.first.id}/view')`.
  - Do NOT push the empty `SectionListScreen`.

---

# Role-Based Access Control (RBAC) System API Reference

The VakeelSetu platform uses a granular **Role-Based Access Control (RBAC)** architecture supporting configurable roles, permissions, and user assignments.

### Authorization Model

```text
User ──> UserRole ──> Role ──> RolePermission ──> Permission
```

- **Admin Unrestricted Access:** Admin accounts automatically possess full system access and bypass permission restrictions.
- **Configurable Roles:** Roles like `CONTENT_CREATOR`, `LEAD_USER`, and custom administrator-created roles have dynamically assigned permissions.
- **Server-Side Verification:** Authorization is strictly enforced on the backend via the `requirePermission(...)` middleware.

---

## RBAC Endpoints

### 1. Create a Role
- **Method:** `POST`
- **URL:** `/api/admin/roles`
- **Authentication:** Bearer Token / Cookie (Admin / `roles:manage`)
- **Required Permission:** `roles:manage`
- **Request Body:**
```json
{
  "name": "LEAD_USER",
  "displayName": "Lead User",
  "description": "Can view operational data such as users, advocates, and feedback.",
  "permissionCodes": ["users:view", "advocates:view", "feedback:view"]
}
```
- **Response (201 Created):**
```json
{
  "success": true,
  "message": "Role 'LEAD_USER' created successfully.",
  "role": {
    "id": "a5d09f74-32aa-4eb7-a720-d3224b74548e",
    "name": "LEAD_USER",
    "displayName": "Lead User",
    "description": "Can view operational data such as users, advocates, and feedback.",
    "isActive": true,
    "isSystem": false,
    "permissionsCount": 3,
    "permissions": [
      { "id": "uuid", "code": "users:view", "name": "View Users", "module": "USERS" },
      { "id": "uuid", "code": "advocates:view", "name": "View Advocates", "module": "ADVOCATES" },
      { "id": "uuid", "code": "feedback:view", "name": "View Feedback", "module": "FEEDBACK" }
    ],
    "createdAt": "2026-10-07T14:50:00.000Z",
    "updatedAt": "2026-10-07T14:50:00.000Z"
  }
}
```
- **Error Responses:**
  - `400 Bad Request`: Validation error or invalid permission codes.
  - `401 Unauthorized`: Missing or invalid session token.
  - `403 Forbidden`: Insufficient permissions.
  - `409 Conflict`: Role name already exists.

---

### 2. List Roles
- **Method:** `GET`
- **URL:** `/api/admin/roles?page=1&limit=20&search=lead&isActive=true`
- **Authentication:** Bearer Token / Cookie (Admin / `roles:manage`)
- **Required Permission:** `roles:manage`
- **Response (200 OK):**
```json
{
  "success": true,
  "roles": [
    {
      "id": "a5d09f74-32aa-4eb7-a720-d3224b74548e",
      "name": "LEAD_USER",
      "displayName": "Lead User",
      "description": "Can view operational data.",
      "isActive": true,
      "isSystem": true,
      "permissionsCount": 4,
      "permissions": [...]
    }
  ],
  "pagination": {
    "currentPage": 1,
    "limit": 20,
    "totalRoles": 2,
    "totalPages": 1,
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

---

### 3. Get Role Details
- **Method:** `GET`
- **URL:** `/api/admin/roles/:id`
- **Authentication:** Bearer Token / Cookie (Admin / `roles:manage`)
- **Required Permission:** `roles:manage`
- **Response (200 OK):**
```json
{
  "success": true,
  "role": {
    "id": "a5d09f74-32aa-4eb7-a720-d3224b74548e",
    "name": "CONTENT_CREATOR",
    "displayName": "Content Creator",
    "description": "Manages legal content and blogs.",
    "isActive": true,
    "isSystem": true,
    "permissionsCount": 22,
    "permissions": [...]
  }
}
```
- **Error Response:** `404 Not Found` if role does not exist.

---

### 4. Update Role
- **Method:** `PUT` or `PATCH`
- **URL:** `/api/admin/roles/:id`
- **Authentication:** Bearer Token / Cookie (Admin / `roles:manage`)
- **Required Permission:** `roles:manage`
- **Request Body:**
```json
{
  "displayName": "Lead Operations User",
  "description": "Updated description for lead operations",
  "permissionCodes": ["users:view", "advocates:view", "feedback:view", "consultancy:view"]
}
```
- **Response (200 OK):** Returns updated role object.

---

### 5. Activate / Deactivate Role
- **Method:** `PATCH`
- **URL:** `/api/admin/roles/:id/status`
- **Authentication:** Bearer Token / Cookie (Admin / `roles:manage`)
- **Required Permission:** `roles:manage`
- **Request Body:**
```json
{
  "isActive": false
}
```
- **Response (200 OK):**
```json
{
  "success": true,
  "message": "Role 'LEAD_USER' deactivated successfully.",
  "role": { ... }
}
```

---

### 6. Delete Role
- **Method:** `DELETE`
- **URL:** `/api/admin/roles/:id`
- **Authentication:** Bearer Token / Cookie (Admin / `roles:manage`)
- **Required Permission:** `roles:manage`
- **Response (200 OK):**
```json
{
  "success": true,
  "message": "Role 'CUSTOM_ROLE' deleted successfully."
}
```
- **Error Response:** `400 Bad Request` if attempting to delete a default system role.

---

### 7. Assign Permissions to Role
- **Method:** `POST`
- **URL:** `/api/admin/roles/:id/permissions`
- **Authentication:** Bearer Token / Cookie (Admin / `roles:manage`)
- **Required Permission:** `roles:manage`
- **Request Body:**
```json
{
  "permissionCodes": ["advocates:approve", "advocates:reject"]
}
```
- **Response (200 OK):** Returns role object with updated permissions.

---

### 8. Remove Permissions from Role
- **Method:** `DELETE`
- **URL:** `/api/admin/roles/:id/permissions`
- **Authentication:** Bearer Token / Cookie (Admin / `roles:manage`)
- **Required Permission:** `roles:manage`
- **Request Body:**
```json
{
  "permissionCodes": ["advocates:approve"]
}
```
- **Response (200 OK):** Returns role object with remaining permissions.

---

### 9. List All Available System Permissions
- **Method:** `GET`
- **URL:** `/api/admin/permissions?grouped=true&module=ADVOCATES`
- **Authentication:** Bearer Token / Cookie (Admin / `roles:manage`)
- **Required Permission:** `roles:manage`
- **Response (200 OK):**
```json
{
  "success": true,
  "grouped": true,
  "totalPermissions": 37,
  "modules": {
    "BLOGS": [
      { "id": "uuid", "code": "blogs:read", "name": "View Blogs" },
      { "id": "uuid", "code": "blogs:create", "name": "Create Blog" },
      { "id": "uuid", "code": "blogs:update", "name": "Update Blog" },
      { "id": "uuid", "code": "blogs:delete", "name": "Delete Blog" }
    ],
    "ADVOCATES": [
      { "id": "uuid", "code": "advocates:view", "name": "View Advocates" },
      { "id": "uuid", "code": "advocates:approve", "name": "Approve Advocate Profiles" },
      { "id": "uuid", "code": "advocates:reject", "name": "Reject Advocate Profiles" },
      { "id": "uuid", "code": "advocates:update_status", "name": "Update Advocate Status" },
      { "id": "uuid", "code": "advocates:delete", "name": "Manage Advocate Deletion" }
    ],
    "USERS": [
      { "id": "uuid", "code": "users:view", "name": "View Users" }
    ],
    "FEEDBACK": [
      { "id": "uuid", "code": "feedback:view", "name": "View Feedback" },
      { "id": "uuid", "code": "feedback:delete", "name": "Delete Feedback" }
    ],
    "HELP": [
      { "id": "uuid", "code": "help:view", "name": "View Help Requests" },
      { "id": "uuid", "code": "help:respond", "name": "Respond to Help Requests" }
    ]
  }
}
```

---

### 10. Assign Role to Staff Account (Legacy Endpoint)
> [!IMPORTANT]
> **Staff Only**: Roles in this system are strictly for Admin Panel staff accounts (`ContentCreator`). Normal clients (`User`) and advocates (`Advocate`) cannot hold roles. This endpoint accepts only staff account IDs. Passing a client or advocate ID returns `400 Bad Request`. To assign roles directly upon creation, use `POST /api/admin/content-creators`.

- **Method:** `POST`
- **URL:** `/api/admin/users/:userId/roles`
- **Authentication:** Bearer Token / Cookie (Admin / `roles:manage`)
- **Required Permission:** `roles:manage`
- **Request Body:**
```json
{
  "roleName": "LEAD_USER",
  "userType": "CONTENT_CREATOR"
}
```
- **Response (200 OK):**
```json
{
  "success": true,
  "message": "Role 'LEAD_USER' assigned to user successfully.",
  "userRole": {
    "id": "uuid",
    "userId": "user-uuid",
    "userType": "USER",
    "role": {
      "id": "role-uuid",
      "name": "LEAD_USER",
      "displayName": "Lead User",
      "permissionsCount": 4
    },
    "createdAt": "2026-10-07T14:50:00.000Z"
  }
}
```

---

### 11. Get Roles & Permissions Assigned to User
- **Method:** `GET`
- **URL:** `/api/admin/users/:userId/roles?userType=USER`
- **Authentication:** Bearer Token / Cookie (Admin / `roles:manage`)
- **Required Permission:** `roles:manage`
- **Response (200 OK):**
```json
{
  "success": true,
  "userId": "user-uuid",
  "roles": [ ... ],
  "roleNames": ["LEAD_USER"],
  "permissions": [ ... ],
  "permissionCodes": ["users:view", "advocates:view", "feedback:view", "consultancy:view"]
}
```

---

### 12. Remove Role from User
- **Method:** `DELETE`
- **URL:** `/api/admin/users/:userId/roles/:roleId`
- **Authentication:** Bearer Token / Cookie (Admin / `roles:manage`)
- **Required Permission:** `roles:manage`
- **Response (200 OK):**
```json
{
  "success": true,
  "message": "Role removed from user successfully."
}
```

---

### 13. List Users (Admin & Lead User)
- **Method:** `GET`
- **URL:** `/api/admin/users?page=1&limit=20&search=user&role=LEAD_USER`
- **Authentication:** Bearer Token / Cookie (Admin or Lead User with `users:view`)
- **Required Permission:** `users:view`
- **Response (200 OK):**
```json
{
  "success": true,
  "users": [
    {
      "id": "uuid",
      "fullName": "Shivam Singh",
      "email": "user@example.com",
      "phone": "+919876543210",
      "city": "Mumbai",
      "state": "Maharashtra",
      "pincode": "400001",
      "status": "ACTIVE",
      "assignedRoles": [
        {
          "id": "role-uuid",
          "name": "LEAD_USER",
          "displayName": "Lead User",
          "isActive": true
        }
      ]
    }
  ],
  "pagination": {
    "currentPage": 1,
    "limit": 20,
    "totalUsers": 1,
    "totalPages": 1,
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

---

### 14. Get User Details (Admin & Lead User)
- **Method:** `GET`
- **URL:** `/api/admin/users/:userId`
- **Authentication:** Bearer Token / Cookie (Admin or Lead User with `users:view`)
- **Required Permission:** `users:view`
- **Response (200 OK):**
```json
{
  "success": true,
  "user": {
    "id": "uuid",
    "fullName": "Shivam Singh",
    "email": "user@example.com",
    "phone": "+919876543210",
    "city": "Mumbai",
    "state": "Maharashtra",
    "pincode": "400001",
    "status": "ACTIVE",
    "roles": [...],
    "permissions": [...]
  }
}
```

---

## 24. Admin Content Creator Access & Management

### Overview

The platform provides full parity of content management operations to the **System Administrator (`ADMIN`)**. The Admin can perform all create/write, update, and delete actions across the entire legal hierarchy, statutory modules, articles, and citizen legal guidance systems that were previously dedicated to the `CONTENT_CREATOR` role.

All content management endpoints now live under the unified `/api/admin/*` route prefix with fine-grained RBAC permissions (see **Section 25** for migration mappings and Postman workflows).

### Role Authorization Matrix

| Module / Action | HTTP Method | Endpoint | Public | USER | ADVOCATE | CONTENT_CREATOR | ADMIN |
|---|---|---|---|---|---|---|---|
| **Bearer Acts Single Write** | `POST` | `/api/admin/bearer-acts` | ❌ 401 | ❌ 403 | ❌ 403 | ✅ Allowed | ✅ **Allowed** |
| **Upload Act PDFs** | `POST` | `/api/admin/acts/:actId/pdfs` | ❌ 401 | ❌ 403 | ❌ 403 | ✅ Allowed | ✅ **Allowed** |
| **Attach Predefined PDF** | `POST` | `/api/admin/acts/:actId/predefined-pdfs` | ❌ 401 | ❌ 403 | ❌ 403 | ✅ Allowed | ✅ **Allowed** |
| **Sync Predefined PDFs** | `POST` | `/api/admin/acts/predefined-pdfs/sync` | ❌ 401 | ❌ 403 | ❌ 403 | ✅ Allowed | ✅ **Allowed** |
| **Delete Act PDF** | `DELETE` | `/api/admin/acts/pdfs/:id` | ❌ 401 | ❌ 403 | ❌ 403 | ✅ Allowed | ✅ **Allowed** |
| **Create Blog** | `POST` | `/api/admin/blogs` | ❌ 401 | ❌ 403 | ❌ 403 | ✅ Allowed | ✅ **Allowed** |
| **Update Blog** | `PUT` | `/api/admin/blogs/:id` | ❌ 401 | ❌ 403 | ❌ 403 | ✅ Allowed (Owner) | ✅ **Allowed (All)** |
| **Delete Blog** | `DELETE` | `/api/admin/blogs/:id` | ❌ 401 | ❌ 403 | ❌ 403 | ✅ Allowed (Owner) | ✅ **Allowed (All)** |
| **Create Guide** | `POST` | `/api/admin/guides` | ❌ 401 | ❌ 403 | ❌ 403 | ✅ Allowed | ✅ **Allowed** |
| **Update Guide** | `PATCH` | `/api/admin/guides/:id` | ❌ 401 | ❌ 403 | ❌ 403 | ✅ Allowed | ✅ **Allowed** |
| **Delete Guide** | `DELETE` | `/api/admin/guides/:id` | ❌ 401 | ❌ 403 | ❌ 403 | ✅ Allowed | ✅ **Allowed** |
| **Create Update** | `POST` | `/api/admin/updates` | ❌ 401 | ❌ 403 | ❌ 403 | ✅ Allowed | ✅ **Allowed** |
| **Update Update** | `PATCH` | `/api/admin/updates/:id` | ❌ 401 | ❌ 403 | ❌ 403 | ✅ Allowed | ✅ **Allowed** |
| **Delete Update** | `DELETE` | `/api/admin/updates/:id` | ❌ 401 | ❌ 403 | ❌ 403 | ✅ Allowed | ✅ **Allowed** |
| **Create IPC Section** | `POST` | `/api/admin/ipc` | ❌ 401 | ❌ 403 | ❌ 403 | ✅ Allowed | ✅ **Allowed** |
| **Edit IPC Section** | `PATCH` | `/api/admin/ipc/:ipcId` | ❌ 401 | ❌ 403 | ❌ 403 | ✅ Allowed | ✅ **Allowed** |
| **Create BNS Section** | `POST` | `/api/admin/bns` | ❌ 401 | ❌ 403 | ❌ 403 | ✅ Allowed | ✅ **Allowed** |
| **Edit BNS Section** | `PATCH` | `/api/admin/bns/:bnsId` | ❌ 401 | ❌ 403 | ❌ 403 | ✅ Allowed | ✅ **Allowed** |
| **Create User Right** | `POST` | `/api/admin/user-rights` | ❌ 401 | ❌ 403 | ❌ 403 | ✅ Allowed | ✅ **Allowed** |
| **Update User Right** | `PATCH` | `/api/admin/user-rights/:id` | ❌ 401 | ❌ 403 | ❌ 403 | ✅ Allowed | ✅ **Allowed** |
| **Delete User Right** | `DELETE` | `/api/admin/user-rights/:id` | ❌ 401 | ❌ 403 | ❌ 403 | ✅ Allowed | ✅ **Allowed** |

---

### Detailed Admin Content Creator API Reference

#### 1. Bearer Acts Hierarchy Management (Single Write API)
- **Method:** `POST`
- **Endpoint:** `/api/admin/bearer-acts`
- **Authentication:** Bearer Token / Cookie (Admin or Content Creator)
- **Required Role:** `ADMIN` or `CONTENT_CREATOR`
- **Headers:** `Authorization: Bearer <admin_jwt>`, `Content-Type: application/json`

##### A. Create / Update Bearer Act Category
**Request Body (Create):**
```json
{
  "type": "BEARER_ACT",
  "operation": "CREATE",
  "data": {
    "name": "Criminal & Cyber Law Acts"
  }
}
```
**Response (`201 Created`):**
```json
{
  "success": true,
  "message": "Bearer Act category created successfully",
  "data": {
    "id": "bact-uuid",
    "name": "Criminal & Cyber Law Acts",
    "createdAt": "2026-10-07T16:00:00.000Z",
    "updatedAt": "2026-10-07T16:00:00.000Z"
  }
}
```

##### B. Create / Update Act under Category
**Request Body (Create Act):**
```json
{
  "type": "ACT",
  "operation": "CREATE",
  "data": {
    "bearerActId": "bact-uuid",
    "heading": "The Information Technology Act",
    "act": "IT ACT 2000",
    "year": 2000
  }
}
```
**Response (`201 Created`):**
```json
{
  "success": true,
  "message": "Act created successfully",
  "data": {
    "id": "act-uuid",
    "bearerActId": "bact-uuid",
    "heading": "The Information Technology Act",
    "act": "IT ACT 2000",
    "year": 2000,
    "createdAt": "2026-10-07T16:00:00.000Z",
    "updatedAt": "2026-10-07T16:00:00.000Z"
  }
}
```

##### C. Create / Update Section under Act
**Request Body (Create Section):**
```json
{
  "type": "SECTION",
  "operation": "CREATE",
  "data": {
    "actId": "act-uuid",
    "section": "Section 66A",
    "chapterNo": 11,
    "chapterName": "Offences",
    "title": "Punishment for sending offensive messages through communication service",
    "description": "Any person who sends, by means of a computer resource...",
    "metaData": "IT Act offences and punishments"
  }
}
```
**Response (`201 Created`):**
```json
{
  "success": true,
  "message": "Act section created successfully",
  "data": {
    "id": "section-uuid",
    "actId": "act-uuid",
    "section": "Section 66A",
    "sectionOrder": 66.01,
    "chapterNo": 11,
    "chapterName": "Offences",
    "title": "Punishment for sending offensive messages...",
    "description": "Any person who sends...",
    "metaData": "IT Act offences and punishments",
    "createdAt": "2026-10-07T16:00:00.000Z",
    "updatedAt": "2026-10-07T16:00:00.000Z"
  }
}
```

---

#### 2. Act PDFs Upload & Management

##### A. Multipart PDF Upload
- **Method:** `POST`
- **Endpoint:** `/api/admin/acts/:actId/pdfs` *(or `/api/admin/acts/pdfs` with `actId` in form data)*
- **Authentication:** Bearer Token / Cookie (Admin or Content Creator)
- **Content-Type:** `multipart/form-data`
- **Form Data Fields:**
  - `displayName` (text, required): Custom display name for the PDF
  - `pdfs` or `pdf` (file, required): One or more `.pdf` files (MIME: `application/pdf`, up to 50MB each)
  - `actId` (text, required if using query-less path)
- **Response (`201 Created`):**
```json
{
  "success": true,
  "message": "1 PDF(s) uploaded successfully",
  "count": 1,
  "data": [
    {
      "id": "pdf-uuid",
      "actId": "act-uuid",
      "displayName": "Official Bare Act PDF",
      "fileName": "it_act_2000.pdf",
      "filePath": "uploads/acts/it_act_2000-1728300000000.pdf",
      "fileSize": 1048576,
      "mimeType": "application/pdf",
      "viewUrl": "https://api.vakeelsetu.com/api/acts/pdfs/pdf-uuid/view",
      "downloadUrl": "https://api.vakeelsetu.com/api/acts/pdfs/pdf-uuid/download",
      "createdAt": "2026-10-07T16:00:00.000Z"
    }
  ]
}
```

##### B. Attach Predefined Local PDF
- **Method:** `POST`
- **Endpoint:** `/api/admin/acts/:actId/predefined-pdfs`
- **Authentication:** Bearer Token / Cookie (Admin or Content Creator)
- **Request Body:**
```json
{
  "displayName": "Official Government Gazette",
  "fileName": "it_act_2000.pdf",
  "filePath": "uploads/acts/it_act_2000.pdf"
}
```
- **Response (`201 Created` / `200 OK` if duplicate):**
```json
{
  "success": true,
  "message": "Predefined PDF attached successfully",
  "isDuplicate": false,
  "data": {
    "id": "pdf-uuid",
    "actId": "act-uuid",
    "displayName": "Official Government Gazette",
    "fileName": "it_act_2000.pdf",
    "filePath": "uploads/acts/it_act_2000.pdf",
    "viewUrl": "https://api.vakeelsetu.com/api/acts/pdfs/pdf-uuid/view",
    "downloadUrl": "https://api.vakeelsetu.com/api/acts/pdfs/pdf-uuid/download"
  }
}
```

##### C. Delete PDF Attachment
- **Method:** `DELETE`
- **Endpoint:** `/api/admin/acts/pdfs/:id`
- **Authentication:** Bearer Token / Cookie (Admin or Content Creator)
- **Response (`200 OK`):**
```json
{
  "success": true,
  "message": "PDF attachment deleted successfully"
}
```

---

#### 3. Guides Management

##### A. Create Guide
- **Method:** `POST`
- **Endpoint:** `/api/admin/guides`
- **Authentication:** Bearer Token / Cookie (Admin or Content Creator)
- **Request Body:**
```json
{
  "title": "How to File a Cyber Crime Complaint",
  "description": "Step 1: Visit the national cyber crime reporting portal..."
}
```
- **Response (`201 Created`):**
```json
{
  "success": true,
  "message": "Guide created successfully",
  "data": {
    "id": "guide-uuid",
    "title": "How to File a Cyber Crime Complaint",
    "description": "Step 1: Visit the national cyber crime reporting portal...",
    "createdAt": "2026-10-07T16:00:00.000Z",
    "updatedAt": "2026-10-07T16:00:00.000Z"
  }
}
```

##### B. Update Guide
- **Method:** `PATCH`
- **Endpoint:** `/api/admin/guides/:id`
- **Request Body:**
```json
{
  "title": "How to File a Cyber Crime Complaint (Updated 2026)"
}
```
- **Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Guide updated successfully",
  "data": {
    "id": "guide-uuid",
    "title": "How to File a Cyber Crime Complaint (Updated 2026)",
    "description": "Step 1: Visit the national cyber crime reporting portal...",
    "updatedAt": "2026-10-07T16:05:00.000Z"
  }
}
```

##### C. Delete Guide
- **Method:** `DELETE`
- **Endpoint:** `/api/admin/guides/:id`
- **Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Guide deleted successfully"
}
```

---

#### 4. Updates Management

##### A. Create Update
- **Method:** `POST`
- **Endpoint:** `/api/admin/updates`
- **Authentication:** Bearer Token / Cookie (Admin or Content Creator)
- **Request Body:**
```json
{
  "title": "Revision of Cyber Security Compliance Guidelines",
  "oldDescription": "Mandatory 6-hour incident reporting requirement under 2022 norms.",
  "newDescription": "Updated reporting framework aligning with DPDP rules 2026."
}
```
- **Response (`201 Created`):**
```json
{
  "success": true,
  "message": "Update created successfully",
  "data": {
    "id": "update-uuid",
    "title": "Revision of Cyber Security Compliance Guidelines",
    "oldDescription": "Mandatory 6-hour incident reporting requirement under 2022 norms.",
    "newDescription": "Updated reporting framework aligning with DPDP rules 2026.",
    "createdAt": "2026-10-07T16:00:00.000Z",
    "updatedAt": "2026-10-07T16:00:00.000Z"
  }
}
```

##### B. Update Update
- **Method:** `PATCH`
- **Endpoint:** `/api/admin/updates/:id`
- **Request Body:**
```json
{
  "newDescription": "Final approved reporting framework under DPDP rules 2026."
}
```
- **Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Update updated successfully",
  "data": {
    "id": "update-uuid",
    "title": "Revision of Cyber Security Compliance Guidelines",
    "oldDescription": "Mandatory 6-hour incident reporting requirement under 2022 norms.",
    "newDescription": "Final approved reporting framework under DPDP rules 2026.",
    "updatedAt": "2026-10-07T16:05:00.000Z"
  }
}
```

##### C. Delete Update
- **Method:** `DELETE`
- **Endpoint:** `/api/admin/updates/:id`
- **Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Update deleted successfully"
}
```

---

#### 5. IPC & BNS Sections Management

##### A. Create IPC Section
- **Method:** `POST`
- **Endpoint:** `/api/admin/ipc`
- **Authentication:** Bearer Token / Cookie (Admin or Content Creator)
- **Request Body:**
```json
{
  "sectionNo": "Section 420",
  "heading": "Cheating and dishonestly inducing delivery of property",
  "paragraph": "Whoever cheats and thereby dishonestly induces the person deceived...",
  "explanation": "A person who falsely promises...",
  "content": "Full statutory definition and case law notes...",
  "metaTitle": "IPC Section 420: Cheating and Dishonesty",
  "keywords": ["cheating", "fraud", "IPC 420"]
}
```
- **Response (`201 Created`):**
```json
{
  "success": true,
  "message": "IPC section created successfully",
  "data": {
    "id": "ipc-uuid",
    "sectionNo": "Section 420",
    "heading": "Cheating and dishonestly inducing delivery of property",
    "paragraph": "Whoever cheats...",
    "explanation": "A person who falsely promises...",
    "content": "Full statutory definition...",
    "metaTitle": "IPC Section 420: Cheating and Dishonesty",
    "keywords": ["cheating", "fraud", "IPC 420"]
  }
}
```

##### B. Edit IPC Section
- **Method:** `PATCH`
- **Endpoint:** `/api/admin/ipc/:ipcId`
- **Request Body:**
```json
{
  "heading": "Cheating and dishonestly inducing delivery of property (Updated Notes)"
}
```
- **Response (`200 OK`):**
```json
{
  "success": true,
  "message": "IPC section updated successfully",
  "data": {
    "id": "ipc-uuid",
    "sectionNo": "Section 420",
    "heading": "Cheating and dishonestly inducing delivery of property (Updated Notes)"
  }
}
```

##### C. Create BNS Section
- **Method:** `POST`
- **Endpoint:** `/api/admin/bns`
- **Authentication:** Bearer Token / Cookie (Admin or Content Creator)
- **Request Body:**
```json
{
  "sectionNo": "Section 318",
  "heading": "Cheating",
  "paragraph": "Whoever, by deceiving any person...",
  "explanation": "Explanation regarding dishonest intention...",
  "content": "Full BNS Section 318 text...",
  "metaTitle": "BNS Section 318: Cheating and Penalties",
  "keywords": ["bns 318", "cheating", "bharatiya nyaya sanhita"]
}
```
- **Response (`201 Created`):**
```json
{
  "success": true,
  "message": "BNS section created successfully",
  "data": {
    "id": "bns-uuid",
    "sectionNo": "Section 318",
    "heading": "Cheating",
    "paragraph": "Whoever, by deceiving any person..."
  }
}
```

##### D. Edit BNS Section
- **Method:** `PATCH`
- **Endpoint:** `/api/admin/bns/:bnsId`
- **Request Body:**
```json
{
  "heading": "Cheating and Penalties under BNS"
}
```
- **Response (`200 OK`):**
```json
{
  "success": true,
  "message": "BNS section updated successfully",
  "data": {
    "id": "bns-uuid",
    "sectionNo": "Section 318",
    "heading": "Cheating and Penalties under BNS"
  }
}
```

---

#### 6. User Rights Management

##### A. Create User Right (Multipart / Optional Photo)
- **Method:** `POST`
- **Endpoint:** `/api/admin/user-rights`
- **Authentication:** Bearer Token / Cookie (Admin or Content Creator)
- **Content-Type:** `multipart/form-data` or `application/json`
- **Form Fields:**
  - `title` (text, required): Title of citizen right
  - `description` (text, required): Detailed explanation
  - `photo` (file, optional): Image file (`image/jpeg`, `image/png`, `image/webp`, max 5MB)
- **Response (`201 Created`):**
```json
{
  "success": true,
  "message": "User Right created successfully",
  "data": {
    "id": "user-right-uuid",
    "title": "Right to Free Legal Aid",
    "description": "Under Article 39A of the Constitution of India...",
    "photo": "https://res.cloudinary.com/vakeelsetu/image/upload/v123456/legal_aid.webp",
    "createdAt": "2026-10-07T16:00:00.000Z",
    "updatedAt": "2026-10-07T16:00:00.000Z"
  }
}
```

##### B. Update User Right
- **Method:** `PATCH`
- **Endpoint:** `/api/admin/user-rights/:id`
- **Content-Type:** `multipart/form-data` or `application/json`
- **Form Fields:**
  - `title` (text, optional)
  - `description` (text, optional)
  - `photo` (file, optional, replaces existing image on Cloudinary)
- **Response (`200 OK`):**
```json
{
  "success": true,
  "message": "User Right updated successfully",
  "data": {
    "id": "user-right-uuid",
    "title": "Right to Free Legal Aid (Updated)",
    "description": "Under Article 39A...",
    "photo": "https://res.cloudinary.com/vakeelsetu/image/upload/v123456/legal_aid.webp"
  }
}
```

##### C. Delete User Right
- **Method:** `DELETE`
- **Endpoint:** `/api/admin/user-rights/:id`
- **Response (`200 OK`):**
```json
{
  "success": true,
  "message": "User Right deleted successfully"
}
```

---

#### 7. Blog Posts Management

##### A. Create Blog
- **Method:** `POST`
- **Endpoint:** `/api/admin/blogs`
- **Authentication:** Bearer Token / Cookie (Admin or Content Creator)
- **Content-Type:** `multipart/form-data`
- **Form Fields:**
  - `heading` (text, required)
  - `title` (text, required)
  - `date` (text, required, ISO format)
  - `writtenBy` (text, required)
  - `content` (text, required)
  - `image` (file, required, JPEG/PNG/WEBP up to 5MB)
  - `metaTitle` (text, optional)
  - `metaDescription` (text, optional)
  - `metaKeywords` (text, optional)
- **Response (`201 Created`):**
```json
{
  "success": true,
  "message": "Blog created successfully",
  "blog": {
    "id": "blog-uuid",
    "heading": "Understanding Criminal Procedure Reforms",
    "title": "Comprehensive Guide to BNSS 2023",
    "date": "2026-10-07T00:00:00.000Z",
    "writtenBy": "System Admin",
    "content": "The transition from CrPC to BNSS...",
    "image": "https://res.cloudinary.com/...",
    "slug": "comprehensive-guide-to-bnss-2023"
  }
}
```

##### B. Update Blog
- **Method:** `PUT`
- **Endpoint:** `/api/admin/blogs/:id`
- **Authentication:** Bearer Token / Cookie (Admin or Content Creator Owner)
- **Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Blog updated successfully",
  "blog": {
    "id": "blog-uuid",
    "title": "Comprehensive Guide to BNSS 2023 (Revised Edition)"
  }
}
```

##### C. Delete Blog
- **Method:** `DELETE`
- **Endpoint:** `/api/admin/blogs/:id`
- **Authentication:** Bearer Token / Cookie (Admin or Content Creator Owner)
- **Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Blog deleted successfully"
}
```

---

### Postman Testing Guide for Admin Content Creator Access

1. **Admin Login:**
   - **Method:** `POST`
   - **URL:** `{{base_url}}/api/admin/login`
   - **Headers:** `Content-Type: application/json`
   - **Body:**
     ```json
     {
       "email": "{{admin_email}}",
       "password": "{{admin_password}}"
     }
     ```
   - **Test Script / Variable extraction:**
     ```javascript
     const res = pm.response.json();
     if (res.token) {
       pm.environment.set("admin_token", res.token);
     }
     ```

2. **Bearer Acts Hierarchy Write Test:**
   - **Method:** `POST`
   - **URL:** `{{base_url}}/api/admin/bearer-acts`
   - **Headers:**
     - `Authorization: Bearer {{admin_token}}`
     - `Content-Type: application/json`
   - **Body:**
     ```json
     {
       "type": "BEARER_ACT",
       "operation": "CREATE",
       "data": { "name": "Civil Dispute Resolution Acts" }
     }
     ```

3. **Multipart PDF Upload Test:**
   - **Method:** `POST`
   - **URL:** `{{base_url}}/api/admin/acts/{{act_id}}/pdfs`
   - **Headers:**
     - `Authorization: Bearer {{admin_token}}`
   - **Body:** Select `form-data`
     - `displayName` (Text): `Official Bare Act 2026`
     - `pdfs` (File): Select any `.pdf` file from disk

4. **Guides CRUD Test:**
   - **Method:** `POST`
   - **URL:** `{{base_url}}/api/admin/guides`
   - **Headers:**
     - `Authorization: Bearer {{admin_token}}`
     - `Content-Type: application/json`
   - **Body:**
     ```json
     {
       "title": "Legal Rights on Arrest",
       "description": "Key protections under Article 22 and Section 50..."
     }
     ```

5. **Security Verification (Negative Tests):**
   - Attempt any of the above endpoints with a normal User token (`Authorization: Bearer {{user_token}}`) or Advocate token (`Authorization: Bearer {{advocate_token}}`).
   - Expected status: `403 Forbidden` (`Access forbidden. Insufficient permissions.` or `Access forbidden. Admin panel access required.`).
   - Attempt without `Authorization` header.
   - Expected status: `401 Unauthorized` (`Authentication required. Please login.`).



---

## 25. Admin Panel — Unified Login, Roles & Content (Postman Guide)

This section provides the complete reference and step-by-step Postman testing workflow for the unified Admin panel back-office API.
All back-office routes now live exclusively under `/api/admin/*`. "Content Creator" is no longer a separate API prefix, but an RBAC role (`CONTENT_CREATOR`) assigned by the primary admin to staff records stored in the `ContentCreator` database table.

---

### 25.1 Route Migration Mapping (Old vs. New)

| Category | Operation | HTTP Method | Old Route | New Route | Permissions Required |
|---|---|---|---|---|---|
| **Auth** | Unified Admin / Staff Login | `POST` | `/api/content-creator/login` *(removed, returns 404)* | `/api/admin/login` | None (Public login endpoint) |
| **Blogs** | Create Blog | `POST` | `/api/blogs` | `/api/admin/blogs` | `blogs:create` / Admin |
| **Blogs** | Update Blog | `PUT` | `/api/blogs/:id` | `/api/admin/blogs/:id` | `blogs:update` / Admin |
| **Blogs** | Delete Blog | `DELETE` | `/api/blogs/:id` | `/api/admin/blogs/:id` | `blogs:delete` / Admin |
| **IPC** | Create IPC Section | `POST` | `/api/content-creator/ipc` | `/api/admin/ipc` | `ipc:create` / Admin |
| **IPC** | Update IPC Section | `PATCH` | `/api/content-creator/ipc/:ipcId` | `/api/admin/ipc/:ipcId` | `ipc:update` / Admin |
| **BNS** | Create BNS Section | `POST` | `/api/content-creator/bns` | `/api/admin/bns` | `bns:create` / Admin |
| **BNS** | Update BNS Section | `PATCH` | `/api/content-creator/bns/:bnsId` | `/api/admin/bns/:bnsId` | `bns:update` / Admin |
| **Guides** | Create Guide | `POST` | `/api/content-creator/guides` | `/api/admin/guides` | `guides:create` / Admin |
| **Guides** | Update Guide | `PATCH` | `/api/content-creator/guides/:id` | `/api/admin/guides/:id` | `guides:update` / Admin |
| **Guides** | Delete Guide | `DELETE` | `/api/content-creator/guides/:id` | `/api/admin/guides/:id` | `guides:delete` / Admin |
| **Updates** | Create Update | `POST` | `/api/content-creator/updates` | `/api/admin/updates` | `updates:create` / Admin |
| **Updates** | Update Update | `PATCH` | `/api/content-creator/updates/:id` | `/api/admin/updates/:id` | `updates:update` / Admin |
| **Updates** | Delete Update | `DELETE` | `/api/content-creator/updates/:id` | `/api/admin/updates/:id` | `updates:delete` / Admin |
| **User Rights** | Create User Right | `POST` | `/api/content-creator/user-rights` | `/api/admin/user-rights` | `user_rights:create` / Admin |
| **User Rights** | Update User Right | `PATCH` | `/api/content-creator/user-rights/:id` | `/api/admin/user-rights/:id` | `user_rights:update` / Admin |
| **User Rights** | Delete User Right | `DELETE` | `/api/content-creator/user-rights/:id` | `/api/admin/user-rights/:id` | `user_rights:delete` / Admin |
| **Bearer Acts** | Hierarchy Operations | `POST` | `/api/content-creator/bearer-acts` | `/api/admin/bearer-acts` | `acts:create` or `acts:update` / Admin |
| **Act PDFs** | Upload Multipart PDF | `POST` | `/api/content-creator/acts/:actId/pdfs` | `/api/admin/acts/:actId/pdfs` | `act_pdfs:upload` / Admin |
| **Act PDFs** | Upload Multipart PDF | `POST` | `/api/content-creator/acts/pdfs` | `/api/admin/acts/pdfs` | `act_pdfs:upload` / Admin |
| **Act PDFs** | Attach Predefined PDF | `POST` | `/api/content-creator/acts/:actId/predefined-pdfs` | `/api/admin/acts/:actId/predefined-pdfs` | `act_pdfs:upload` / Admin |
| **Act PDFs** | Sync Predefined PDFs | `POST` | `/api/content-creator/acts/predefined-pdfs/sync` | `/api/admin/acts/predefined-pdfs/sync` | `act_pdfs:sync` / Admin |
| **Act PDFs** | Delete PDF Attachment | `DELETE` | `/api/content-creator/acts/pdfs/:id` | `/api/admin/acts/pdfs/:id` | `act_pdfs:delete` / Admin |
| **Public Reading** | Public GET endpoints | `GET` | `/api/blogs`, `/api/ipc`, `/api/bns`, `/api/guides`, etc. | `/api/blogs`, `/api/ipc`, `/api/bns`, `/api/guides`, etc. | Public (No authentication required) |

> **Note:** All old routes starting with `/api/content-creator/*` now strictly return `404 Not Found`. No backward-compatibility redirects or aliases are maintained.

---

### 25.2 Postman Environment Variables

Configure the following variables in your Postman Environment:

| Variable Name | Description | Example / Initial Value |
|---|---|---|
| `base_url` | Base URL of the backend API | `http://localhost:5000` |
| `admin_email` | Primary Admin login email (from `.env`) | `admin@vakeelsetu.com` |
| `admin_password` | Primary Admin password (from `.env`) | `SuperSecretAdminPassword123` |
| `admin_token` | JWT token extracted from admin login | *(automatically populated by script)* |
| `staff_email` | Content Creator staff email | `editor.staff@vakeelsetu.com` |
| `staff_password` | Content Creator staff password | `SecureStaffPass!456` |
| `staff_id` | UUID of created staff account | *(automatically populated by script)* |
| `staff_token` | JWT token extracted from staff login | *(automatically populated by script)* |

---

### 25.3 End-to-End Postman Workflow

Follow this complete step-by-step sequence to test Admin Panel authentication, RBAC role creation, staff assignment, permission enforcement, and route migration.

```mermaid
sequenceDiagram
    autonumber
    actor Admin as Main Admin
    actor Staff as Staff Creator
    participant API as Express API (/api/admin)

    Admin->>API: 1. POST /api/admin/login (env credentials)
    API-->>Admin: 200 OK (admin_token, accountType: ADMIN, permissions: ['*'])
    Admin->>API: 2. GET /api/admin/permissions
    API-->>Admin: 200 OK (all system permissions list)
    Admin->>API: 3. POST /api/admin/roles (name: BLOG_EDITOR, perm: blogs:read, blogs:create, blogs:update, blogs:delete)
    API-->>Admin: 201 Created (role created)
    Admin->>API: 4. POST /api/admin/content-creators (staff account)
    API-->>Admin: 201 Created (staff_id generated)
    Admin->>API: 5. POST /api/admin/users/:staffId/roles (assign BLOG_EDITOR)
    API-->>Admin: 200 OK (role assigned)
    Staff->>API: 6. POST /api/admin/login (staff credentials)
    API-->>Staff: 200 OK (staff_token, accountType: CONTENT_CREATOR, permissions: blogs:read, blogs:create, blogs:update, blogs:delete)
    Staff->>API: 7. POST /api/admin/blogs (create blog)
    API-->>Staff: 201 Created (authorized by blogs:create)
    Staff->>API: 8. POST /api/admin/ipc (create IPC section)
    API-->>Staff: 403 Forbidden (missing ipc:create permission)
    Staff->>API: 9. GET /api/admin/advocates (list advocates)
    API-->>Staff: 403 Forbidden (missing advocates:view permission)
    Admin->>API: 10. POST /api/admin/ipc (create IPC section)
    API-->>Admin: 201 Created (admin has wildcard '*')
    Admin->>API: 11. POST /api/content-creator/ipc (old route)
    API-->>Admin: 404 Not Found (old routes removed)
```

---

#### Step 1: Admin Login
Logs in using the root environment credentials (`ADMIN_USER_EMAIL` / `ADMIN_USER_PASSWORD`).

- **Method:** `POST`
- **URL:** `{{base_url}}/api/admin/login`
- **Headers:** `Content-Type: application/json`
- **Body:**
```json
{
  "email": "{{admin_email}}",
  "password": "{{admin_password}}"
}
```
- **Tests Script (Postman):**
```javascript
pm.test("Status code is 200", function () {
  pm.response.to.have.status(200);
});

const res = pm.response.json();
pm.test("Admin login returns accountType ADMIN and wildcard permissions", function () {
  pm.expect(res.success).to.be.true;
  pm.expect(res.admin.accountType).to.eql("ADMIN");
  pm.expect(res.admin.permissions).to.include("*");
});

if (res.token) {
  pm.environment.set("admin_token", res.token);
}
```
- **Response Sample (`200 OK`):**
```json
{
  "success": true,
  "message": "Admin login successful",
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "admin": {
    "id": "admin",
    "fullName": "System Administrator",
    "email": "admin@example.com",
    "accountType": "ADMIN",
    "roles": ["ADMIN"],
    "permissions": ["*"]
  }
}
```

---

#### Step 2: List System Permissions
Lists all granular permissions available in the RBAC matrix.

- **Method:** `GET`
- **URL:** `{{base_url}}/api/admin/permissions`
- **Headers:**
  - `Authorization: Bearer {{admin_token}}`
- **Tests Script (Postman):**
```javascript
pm.test("Status code is 200", function () {
  pm.response.to.have.status(200);
});

const res = pm.response.json();
pm.test("Permissions array contains content permissions", function () {
  pm.expect(res.success).to.be.true;
  const permNames = res.permissions.map(p => p.name);
  pm.expect(permNames).to.include("blogs:create");
  pm.expect(permNames).to.include("ipc:create");
});
```
- **Response Sample (`200 OK`):**
```json
{
  "success": true,
  "permissions": [
    { "id": "p-1", "name": "blogs:create", "description": "Create blogs", "module": "blogs" },
    { "id": "p-2", "name": "blogs:update", "description": "Update blogs", "module": "blogs" },
    { "id": "p-3", "name": "blogs:delete", "description": "Delete blogs", "module": "blogs" },
    { "id": "p-4", "name": "ipc:create", "description": "Create IPC sections", "module": "ipc" },
    { "id": "p-5", "name": "bns:create", "description": "Create BNS sections", "module": "bns" }
  ]
}
```

---

#### Step 3: Create Role `BLOG_EDITOR` (`blogs:read`, `blogs:create`, `blogs:update`, `blogs:delete`)
Creates a new custom role with explicit permissions for blog operations only (`blogs:read`, `blogs:create`, `blogs:update`, `blogs:delete`).

- **Method:** `POST`
- **URL:** `{{base_url}}/api/admin/roles`
- **Headers:**
  - `Authorization: Bearer {{admin_token}}`
  - `Content-Type: application/json`
- **Body:**
```json
{
  "name": "BLOG_EDITOR",
  "displayName": "Blog Editor",
  "description": "Content editor with blog management permissions only",
  "permissionCodes": ["blogs:read", "blogs:create", "blogs:update", "blogs:delete"]
}
```
- **Tests Script (Postman):**
```javascript
pm.test("Status code is 201 or 200 (if role already exists)", function () {
  pm.expect([200, 201]).to.include(pm.response.code);
});
```
- **Response Sample (`201 Created`):**
```json
{
  "success": true,
  "message": "Role 'BLOG_EDITOR' created successfully.",
  "role": {
    "id": "e4b10221-36ad-45e0-9ef9-c70a4a822001",
    "name": "BLOG_EDITOR",
    "displayName": "Blog Editor",
    "description": "Content editor with blog management permissions only",
    "isActive": true,
    "isSystem": false,
    "permissionsCount": 4,
    "permissions": [
      {
        "id": "b1111111-0000-0000-0000-000000000001",
        "code": "blogs:read",
        "name": "View Blogs",
        "module": "BLOGS",
        "description": "Allows viewing blogs and blog lists"
      },
      {
        "id": "b1111111-0000-0000-0000-000000000002",
        "code": "blogs:create",
        "name": "Create Blogs",
        "module": "BLOGS",
        "description": "Allows creating new blog posts"
      },
      {
        "id": "b1111111-0000-0000-0000-000000000003",
        "code": "blogs:update",
        "name": "Edit Blogs",
        "module": "BLOGS",
        "description": "Allows updating blog posts"
      },
      {
        "id": "b1111111-0000-0000-0000-000000000004",
        "code": "blogs:delete",
        "name": "Delete Blogs",
        "module": "BLOGS",
        "description": "Allows deleting blog posts"
      }
    ],
    "createdAt": "2026-10-12T10:00:00.000Z",
    "updatedAt": "2026-10-12T10:00:00.000Z"
  }
}
```

---

#### Step 4: Create Staff via `POST /api/admin/content-creators`
Main admin registers a staff account in the `ContentCreator` table.

- **Method:** `POST`
- **URL:** `{{base_url}}/api/admin/content-creators`
- **Headers:**
  - `Authorization: Bearer {{admin_token}}`
  - `Content-Type: application/json`
- **Body:**
```json
{
  "fullName": "Editor Staff Member",
  "email": "{{staff_email}}",
  "password": "{{staff_password}}"
}
```
- **Tests Script (Postman):**
```javascript
pm.test("Status code is 201", function () {
  pm.response.to.have.status(201);
});

const res = pm.response.json();
if (res.creator && res.creator.id) {
  pm.environment.set("staff_id", res.creator.id);
}
```
- **Response Sample (`201 Created`):**
```json
{
  "success": true,
  "message": "Content creator created successfully",
  "creator": {
    "id": "cc-uuid-9876",
    "fullName": "Editor Staff Member",
    "email": "editor.staff@vakeelsetu.com",
    "isActive": true,
    "createdAt": "2026-10-09T10:00:00.000Z"
  }
}
```

---

#### Step 5: Assign Role `BLOG_EDITOR` to Staff
Assigns the role `BLOG_EDITOR` to the newly created staff user using the RBAC assignment endpoint. Note: Roles can only be assigned to Admin Panel staff accounts (`ContentCreator`). Clients and advocates cannot have roles.

- **Method:** `POST`
- **URL:** `{{base_url}}/api/admin/users/{{staff_id}}/roles`
- **Headers:**
  - `Authorization: Bearer {{admin_token}}`
  - `Content-Type: application/json`
- **Body:**
```json
{
  "roleName": "BLOG_EDITOR",
  "userType": "CONTENT_CREATOR"
}
```
- **Tests Script (Postman):**
```javascript
pm.test("Status code is 200 or 201", function () {
  pm.expect([200, 201]).to.include(pm.response.code);
});
```
- **Response Sample (`200 OK`):**
```json
{
  "success": true,
  "message": "Role assigned successfully"
}
```

---

#### Step 6: Staff Login
The staff user logs in at the unified `POST /api/admin/login` endpoint using their email and password.

- **Method:** `POST`
- **URL:** `{{base_url}}/api/admin/login`
- **Headers:** `Content-Type: application/json`
- **Body:**
```json
{
  "email": "{{staff_email}}",
  "password": "{{staff_password}}"
}
```
- **Tests Script (Postman):**
```javascript
pm.test("Status code is 200", function () {
  pm.response.to.have.status(200);
});

const res = pm.response.json();
pm.test("Staff login returns CONTENT_CREATOR accountType and BLOG_EDITOR roles", function () {
  pm.expect(res.success).to.be.true;
  pm.expect(res.admin.accountType).to.eql("CONTENT_CREATOR");
  pm.expect(res.admin.roles).to.include("BLOG_EDITOR");
  pm.expect(res.admin.permissions).to.include("blogs:create");
});

if (res.token) {
  pm.environment.set("staff_token", res.token);
}
```
- **Response Sample (`200 OK`):**
```json
{
  "success": true,
  "message": "Admin login successful",
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "admin": {
    "id": "cc-uuid-9876",
    "fullName": "Editor Staff Member",
    "email": "editor.staff@example.com",
    "accountType": "CONTENT_CREATOR",
    "roles": ["BLOG_EDITOR"],
    "permissions": [
      "blogs:read",
      "blogs:create",
      "blogs:update",
      "blogs:delete"
    ]
  }
}
```

---

#### Step 7: Staff Creates Blog via `POST /api/admin/blogs` (Allowed: `201 Created`)
Because staff has `blogs:create`, creating a blog succeeds.

- **Method:** `POST`
- **URL:** `{{base_url}}/api/admin/blogs`
- **Headers:**
  - `Authorization: Bearer {{staff_token}}`
- **Body:** Select `form-data`
  - `heading` (Text): `Consumer Rights 2026`
  - `title` (Text): `Navigating the E-Commerce Consumer Protection Rules`
  - `date` (Text): `2026-10-09T00:00:00.000Z`
  - `writtenBy` (Text): `Editor Staff Member`
  - `content` (Text): `The latest 2026 amendments provide stringent protection...`
  - `image` (File): *(Select a test image, e.g., image.png)*
- **Tests Script (Postman):**
```javascript
pm.test("Status code is 201 Created", function () {
  pm.response.to.have.status(201);
});

const res = pm.response.json();
pm.test("Blog created successfully", function () {
  pm.expect(res.success).to.be.true;
  pm.expect(res.blog).to.have.property("id");
});
```
- **Response Sample (`201 Created`):**
```json
{
  "success": true,
  "message": "Blog created successfully",
  "blog": {
    "id": "blog-uuid-456",
    "heading": "Consumer Rights 2026",
    "title": "Navigating the E-Commerce Consumer Protection Rules",
    "date": "2026-10-09T00:00:00.000Z",
    "writtenBy": "Editor Staff Member",
    "content": "The latest 2026 amendments provide stringent protection...",
    "image": "https://res.cloudinary.com/vakeelsetu/image/upload/sample.jpg",
    "slug": "navigating-the-e-commerce-consumer-protection-rules"
  }
}
```

---

#### Step 8: Staff Attempts to Create IPC Section (Forbidden: `403 Forbidden`)
Staff only has blog management permissions (`blogs:read`, `blogs:create`, `blogs:update`, `blogs:delete`), so access to IPC section management is rejected.

- **Method:** `POST`
- **URL:** `{{base_url}}/api/admin/ipc`
- **Headers:**
  - `Authorization: Bearer {{staff_token}}`
  - `Content-Type: application/json`
- **Body:**
```json
{
  "sectionNo": "Section 500",
  "heading": "Defamation",
  "paragraph": "Whoever defames another...",
  "explanation": "Explanation on reputation..."
}
```
- **Tests Script (Postman):**
```javascript
pm.test("Status code is 403 Forbidden", function () {
  pm.response.to.have.status(403);
});

const res = pm.response.json();
pm.test("Error message indicates insufficient permissions", function () {
  pm.expect(res.success).to.be.false;
  pm.expect(res.message).to.eql("Access forbidden. Insufficient permissions.");
});
```
- **Response Sample (`403 Forbidden`):**
```json
{
  "success": false,
  "message": "Access forbidden. Insufficient permissions."
}
```

---

#### Step 9: Staff Attempts to Access Advocates Directory Admin (Forbidden: `403 Forbidden`)
Staff has no admin directory permission (`advocates:view`), ensuring isolation between content creation and user management.

- **Method:** `GET`
- **URL:** `{{base_url}}/api/admin/advocates`
- **Headers:**
  - `Authorization: Bearer {{staff_token}}`
- **Tests Script (Postman):**
```javascript
pm.test("Status code is 403 Forbidden", function () {
  pm.response.to.have.status(403);
});

const res = pm.response.json();
pm.test("Access rejected", function () {
  pm.expect(res.success).to.be.false;
  pm.expect(res.message).to.eql("Access forbidden. Insufficient permissions.");
});
```
- **Response Sample (`403 Forbidden`):**
```json
{
  "success": false,
  "message": "Access forbidden. Insufficient permissions."
}
```

---

#### Step 10: Admin Hits Content Routes (Allowed: `201 Created` / `200 OK`)
The main administrator account retains global access (`*`) across all `/api/admin/*` routes.

- **Method:** `POST`
- **URL:** `{{base_url}}/api/admin/ipc`
- **Headers:**
  - `Authorization: Bearer {{admin_token}}`
  - `Content-Type: application/json`
- **Body:**
```json
{
  "sectionNo": "Section 500",
  "heading": "Defamation",
  "paragraph": "Whoever defames another...",
  "explanation": "Explanation on reputation..."
}
```
- **Tests Script (Postman):**
```javascript
pm.test("Status code is 201 Created", function () {
  pm.response.to.have.status(201);
});

const res = pm.response.json();
pm.test("Admin successfully creates IPC section", function () {
  pm.expect(res.success).to.be.true;
});
```
- **Response Sample (`201 Created`):**
```json
{
  "success": true,
  "message": "IPC section created successfully",
  "data": {
    "id": "ipc-uuid-789",
    "sectionNo": "Section 500",
    "heading": "Defamation",
    "paragraph": "Whoever defames another..."
  }
}
```

---

#### Step 11: Access Old Route Path (Expected: `404 Not Found`)
Verify that legacy `/api/content-creator/*` paths return 404 with no silent redirects.

- **Method:** `POST`
- **URL:** `{{base_url}}/api/content-creator/ipc`
- **Headers:**
  - `Authorization: Bearer {{admin_token}}`
  - `Content-Type: application/json`
- **Body:**
```json
{
  "sectionNo": "Section 500",
  "heading": "Defamation"
}
```
- **Tests Script (Postman):**
```javascript
pm.test("Status code is 404 Not Found", function () {
  pm.response.to.have.status(404);
});
```
- **Response Sample (`404 Not Found`):**
```html
<!DOCTYPE html>
<html lang="en">
<head>
<title>Error</title>
</head>
<body>
<pre>Cannot POST /api/content-creator/ipc</pre>
</body>
</html>
```


---

## 26. Staff Accounts & Role Assignment (Admin Panel) — Postman Guide

> [!IMPORTANT]
> **Business Rules for RBAC & Staff Accounts:**
> 1. **Staff Only:** Only accounts created from the Admin Panel (`ContentCreator` / staff accounts) can have RBAC roles. Normal clients (`User`) and advocates (`Advocate`) can NEVER get a role. They stay plain client/advocate accounts.
> 2. **Flexible Active Roles:** The admin can assign any active role—seeded (`CONTENT_CREATOR`, `LEAD_USER`) or any custom role created through `/api/admin/roles`. One or more roles per staff account.
> 3. **Inline Role Assignment:** Roles are assigned in the SAME API that creates the staff account: `POST /api/admin/content-creators`.
> 4. **Role Modification:** The admin can later update/replace a staff account's full role set at `PUT /api/admin/content-creators/:id/roles`.
> 5. **Client/Advocate Role Isolation:** Any legacy roles previously assigned to clients/advocates have zero effect at runtime and can be safely removed using the cleanup script (`npm run cleanup:non-staff-roles`).
> 6. **Root Admin Omnipotence:** The main Admin (`ADMIN_USER_EMAIL` / `ADMIN_USER_PASSWORD`) maintains full global access (`*`) to everything.

---

### 26.1 Endpoint Reference

| Method | Endpoint | Permission | Purpose |
|---|---|---|---|
| `POST` | `/api/admin/content-creators` | `content_creators:create` | Create a staff account with inline roles (defaults to `CONTENT_CREATOR` if no roles provided). |
| `GET` | `/api/admin/content-creators` | `content_creators:view` | List all staff accounts with their assigned roles (optimized batch query, no N+1). |
| `GET` | `/api/admin/content-creators/:id` | `content_creators:view` | Retrieve a single staff account's profile, assigned roles, and effective permissions. |
| `PUT` | `/api/admin/content-creators/:id/roles` | `roles:manage` | Replace a staff account's full role set (requires at least one active role). |
| `POST` | `/api/admin/users/:userId/roles` | `roles:manage` | Legacy assignment endpoint (now strictly works for staff account IDs only; rejects clients/advocates with 400). |
| `DELETE` | `/api/admin/users/:userId/roles/:roleId` | `roles:manage` | Remove a specific assigned role from an account. |

---

### 26.2 Request & Response Samples

#### 1. Create Staff Account with Specific Roles
- **Endpoint:** `POST /api/admin/content-creators`
- **Request Body:**
```json
{
  "fullName": "Blog Editor One",
  "email": "blog.editor@vakeelsetu.com",
  "password": "Editor@12345",
  "roleNames": ["BLOG_EDITOR"]
}
```
*(Accepts `fullName` or `name` in request body).*
- **Response (`201 Created`):**
```json
{
  "success": true,
  "message": "Staff account created successfully",
  "creator": {
    "id": "e81d7398-319b-4322-bfa1-d419a71b8e19",
    "name": "Blog Editor One",
    "fullName": "Blog Editor One",
    "email": "blog.editor@vakeelsetu.com",
    "isActive": true,
    "accountType": "CONTENT_CREATOR",
    "role": "BLOG_EDITOR",
    "roles": ["BLOG_EDITOR"],
    "roleDetails": [
      {
        "id": "7649542a-d221-4f1b-87b6-19e34e56bc78",
        "name": "BLOG_EDITOR",
        "displayName": "Blog Editor"
      }
    ],
    "permissions": [
      "blogs:read",
      "blogs:create",
      "blogs:update",
      "blogs:delete"
    ],
    "createdAt": "2026-10-12T05:40:00.000Z"
  }
}
```

#### 2. Create Staff Account with Default Role (No Roles Sent)
- **Endpoint:** `POST /api/admin/content-creators`
- **Request Body:**
```json
{
  "fullName": "Standard Content Staff",
  "email": "staff.default@vakeelsetu.com",
  "password": "DefaultPass@123"
}
```
- **Response (`201 Created`):**
```json
{
  "success": true,
  "message": "Staff account created successfully",
  "creator": {
    "id": "staff-uuid-2",
    "name": "Standard Content Staff",
    "fullName": "Standard Content Staff",
    "email": "staff.default@vakeelsetu.com",
    "isActive": true,
    "accountType": "CONTENT_CREATOR",
    "role": "CONTENT_CREATOR",
    "roles": ["CONTENT_CREATOR"],
    "roleDetails": [
      {
        "id": "role-uuid-cc",
        "name": "CONTENT_CREATOR",
        "displayName": "Content Creator"
      }
    ],
    "permissions": [
      "blogs:read", "blogs:create", "blogs:update", "blogs:delete",
      "acts:read", "acts:create", "acts:update", "acts:delete",
      "act_pdfs:upload", "act_pdfs:delete", "act_pdfs:sync",
      "ipc:create", "ipc:update", "bns:create", "bns:update",
      "guides:create", "guides:update", "guides:delete",
      "updates:create", "updates:update", "updates:delete",
      "user_rights:create", "user_rights:update", "user_rights:delete"
    ],
    "createdAt": "2026-10-12T05:41:00.000Z"
  }
}
```

#### 3. List Staff Accounts with Roles
- **Endpoint:** `GET /api/admin/content-creators`
- **Response (`200 OK`):**
```json
{
  "success": true,
  "creators": [
    {
      "id": "e81d7398-319b-4322-bfa1-d419a71b8e19",
      "fullName": "Blog Editor One",
      "email": "blog.editor@vakeelsetu.com",
      "isActive": true,
      "createdAt": "2026-10-12T05:40:00.000Z",
      "name": "Blog Editor One",
      "role": "BLOG_EDITOR",
      "roles": ["BLOG_EDITOR"],
      "roleDetails": [
        {
          "id": "7649542a-d221-4f1b-87b6-19e34e56bc78",
          "name": "BLOG_EDITOR",
          "displayName": "Blog Editor",
          "isActive": true
        }
      ]
    }
  ]
}
```

#### 4. Get Staff Account Details
- **Endpoint:** `GET /api/admin/content-creators/:id`
- **Response (`200 OK`):**
```json
{
  "success": true,
  "creator": {
    "id": "e81d7398-319b-4322-bfa1-d419a71b8e19",
    "name": "Blog Editor One",
    "fullName": "Blog Editor One",
    "email": "blog.editor@vakeelsetu.com",
    "isActive": true,
    "accountType": "CONTENT_CREATOR",
    "role": "BLOG_EDITOR",
    "roles": ["BLOG_EDITOR"],
    "roleDetails": [
      {
        "id": "7649542a-d221-4f1b-87b6-19e34e56bc78",
        "name": "BLOG_EDITOR",
        "displayName": "Blog Editor",
        "isActive": true
      }
    ],
    "permissions": [
      "blogs:read",
      "blogs:create",
      "blogs:update",
      "blogs:delete"
    ],
    "createdAt": "2026-10-12T05:40:00.000Z",
    "updatedAt": "2026-10-12T05:40:00.000Z"
  }
}
```

#### 5. Update Staff Account Roles
- **Endpoint:** `PUT /api/admin/content-creators/:id/roles`
- **Request Body:**
```json
{
  "roleNames": ["BLOG_EDITOR", "LEAD_USER"]
}
```
- **Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Staff roles updated successfully",
  "creator": {
    "id": "e81d7398-319b-4322-bfa1-d419a71b8e19",
    "name": "Blog Editor One",
    "fullName": "Blog Editor One",
    "email": "blog.editor@vakeelsetu.com",
    "isActive": true,
    "accountType": "CONTENT_CREATOR",
    "role": "BLOG_EDITOR",
    "roles": [
      "BLOG_EDITOR",
      "LEAD_USER"
    ],
    "roleDetails": [
      {
        "id": "7649542a-d221-4f1b-87b6-19e34e56bc78",
        "name": "BLOG_EDITOR",
        "displayName": "Blog Editor",
        "isActive": true
      },
      {
        "id": "7990f52a-719b-490f-a463-b851b22268c8",
        "name": "LEAD_USER",
        "displayName": "Lead User",
        "isActive": true
      }
    ],
    "permissions": [
      "blogs:read",
      "blogs:create",
      "blogs:update",
      "blogs:delete",
      "users:view",
      "advocates:view",
      "feedback:view",
      "consultancy:view"
    ],
    "createdAt": "2026-10-12T05:40:00.000Z",
    "updatedAt": "2026-10-12T05:45:00.000Z"
  }
}
```

---

### 26.3 Error Responses Table

| Case | Status | Message |
|---|---|---|
| Validation failure | `400 Bad Request` | Zod validation message |
| Email = main admin email | `400 Bad Request` | `This email is reserved for the main admin account.` |
| Duplicate staff email | `400 Bad Request` | `A staff account with this email already exists.` |
| Invalid or inactive role | `400 Bad Request` | `One or more roles are invalid or inactive.` (with `invalidRoles: [...]`) |
| Roles sent without `roles:manage` | `403 Forbidden` | `You need the roles:manage permission to assign roles.` |
| Role assigned to a client or advocate | `400 Bad Request` | `Roles can only be assigned to Admin Panel (staff) accounts. Clients and advocates cannot have roles.` |
| Staff account not found | `404 Not Found` | `Staff account not found.` |
| PUT with no roles | `400 Bad Request` | `At least one role is required.` |
| Reserved role name | `400 Bad Request` | `This role name is reserved.` |

---

### 26.4 Postman Environment Variables

| Variable Name | Description | Example / Populated From |
|---|---|---|
| `base_url` | Base URL of the API server | `http://localhost:5000` |
| `admin_email` | Primary Admin email | `admin@vakeelsetu.com` |
| `admin_password` | Primary Admin password | `SuperSecretAdminPassword123` |
| `admin_token` | JWT Token for Main Admin | Saved from Step 1 |
| `role_id` | UUID of created custom role | Saved from Step 2 |
| `staff_id` | UUID of created staff account | Saved from Step 3 |
| `staff_token` | JWT Token for staff account | Saved from Step 9 |
| `client_user_id` | UUID of a registered client (`User`) | Existing client ID |
| `advocate_id` | UUID of a registered lawyer (`Advocate`) | Existing advocate ID |

---

### 26.5 Step-by-Step Postman Verification Flow

#### Step 1: Main Admin Login
- **Method:** `POST`
- **URL:** `{{base_url}}/api/admin/login`
- **Headers:** `Content-Type: application/json`
- **Body:**
```json
{
  "email": "{{admin_email}}",
  "password": "{{admin_password}}"
}
```
- **Tests Script (Postman):**
```javascript
pm.test("Status code is 200", function () {
  pm.response.to.have.status(200);
});
const res = pm.response.json();
if (res.token) {
  pm.environment.set("admin_token", res.token);
}
```

---

#### Step 2: Create Role `BLOG_EDITOR`
- **Method:** `POST`
- **URL:** `{{base_url}}/api/admin/roles`
- **Headers:**
  - `Authorization: Bearer {{admin_token}}`
  - `Content-Type: application/json`
- **Body:**
```json
{
  "name": "BLOG_EDITOR",
  "displayName": "Blog Editor",
  "description": "Can manage blogs",
  "permissionCodes": ["blogs:read", "blogs:create", "blogs:update", "blogs:delete"]
}
```
- **Tests Script (Postman):**
```javascript
pm.test("Status code is 201 or 200 (if already exists)", function () {
  pm.expect([200, 201]).to.include(pm.response.code);
});
const res = pm.response.json();
if (res.role && res.role.id) {
  pm.environment.set("role_id", res.role.id);
}
```

---

#### Step 3: Create Staff with Role `BLOG_EDITOR`
- **Method:** `POST`
- **URL:** `{{base_url}}/api/admin/content-creators`
- **Headers:**
  - `Authorization: Bearer {{admin_token}}`
  - `Content-Type: application/json`
- **Body:**
```json
{
  "fullName": "Blog Editor One",
  "email": "blog.editor@vakeelsetu.com",
  "password": "Editor@12345",
  "roleNames": ["BLOG_EDITOR"]
}
```
- **Tests Script (Postman):**
```javascript
pm.test("Status code is 201 Created", function () {
  pm.response.to.have.status(201);
});
const res = pm.response.json();
pm.test("Staff has BLOG_EDITOR role", function () {
  pm.expect(res.creator.roles).to.include("BLOG_EDITOR");
});
if (res.creator && res.creator.id) {
  pm.environment.set("staff_id", res.creator.id);
}
```

---

#### Step 4: Create Staff with NO Roles (Defaults to `CONTENT_CREATOR`)
- **Method:** `POST`
- **URL:** `{{base_url}}/api/admin/content-creators`
- **Headers:**
  - `Authorization: Bearer {{admin_token}}`
  - `Content-Type: application/json`
- **Body:**
```json
{
  "fullName": "Default Role Staff",
  "email": "default.staff@vakeelsetu.com",
  "password": "DefaultPass@123"
}
```
- **Tests Script (Postman):**
```javascript
pm.test("Status code is 201 Created", function () {
  pm.response.to.have.status(201);
});
const res = pm.response.json();
pm.test("Staff defaults to CONTENT_CREATOR role", function () {
  pm.expect(res.creator.roles).to.include("CONTENT_CREATOR");
});
```

---

#### Step 5: Create Staff with Invalid Role (Expected: `400 Bad Request`)
- **Method:** `POST`
- **URL:** `{{base_url}}/api/admin/content-creators`
- **Headers:**
  - `Authorization: Bearer {{admin_token}}`
  - `Content-Type: application/json`
- **Body:**
```json
{
  "fullName": "Bad Role Staff",
  "email": "bad.role@vakeelsetu.com",
  "password": "Editor@12345",
  "roleNames": ["DOES_NOT_EXIST"]
}
```
- **Tests Script (Postman):**
```javascript
pm.test("Status code is 400 Bad Request", function () {
  pm.response.to.have.status(400);
});
const res = pm.response.json();
pm.test("Returns invalidRoles array containing DOES_NOT_EXIST", function () {
  pm.expect(res.invalidRoles).to.include("DOES_NOT_EXIST");
});
```

---

#### Step 6: List Staff Accounts (Roles Visible)
- **Method:** `GET`
- **URL:** `{{base_url}}/api/admin/content-creators`
- **Headers:**
  - `Authorization: Bearer {{admin_token}}`
- **Tests Script (Postman):**
```javascript
pm.test("Status code is 200 OK", function () {
  pm.response.to.have.status(200);
});
const res = pm.response.json();
pm.test("Creators list has roles array", function () {
  pm.expect(res.creators[0]).to.have.property("roles");
});
```

---

#### Step 7: Get Staff Details
- **Method:** `GET`
- **URL:** `{{base_url}}/api/admin/content-creators/{{staff_id}}`
- **Headers:**
  - `Authorization: Bearer {{admin_token}}`
- **Tests Script (Postman):**
```javascript
pm.test("Status code is 200 OK", function () {
  pm.response.to.have.status(200);
});
const res = pm.response.json();
pm.test("Creator details return roles and permissions", function () {
  pm.expect(res.creator.roles).to.be.an("array");
  pm.expect(res.creator.permissions).to.be.an("array");
});
```

---

#### Step 8: Update Staff Roles to `["BLOG_EDITOR", "LEAD_USER"]`
- **Method:** `PUT`
- **URL:** `{{base_url}}/api/admin/content-creators/{{staff_id}}/roles`
- **Headers:**
  - `Authorization: Bearer {{admin_token}}`
  - `Content-Type: application/json`
- **Body:**
```json
{
  "roleNames": ["BLOG_EDITOR", "LEAD_USER"]
}
```
- **Tests Script (Postman):**
```javascript
pm.test("Status code is 200 OK", function () {
  pm.response.to.have.status(200);
});
const res = pm.response.json();
pm.test("Staff now has both roles", function () {
  pm.expect(res.creator.roles).to.include("BLOG_EDITOR");
  pm.expect(res.creator.roles).to.include("LEAD_USER");
});
```

---

#### Step 9: Staff Login
- **Method:** `POST`
- **URL:** `{{base_url}}/api/admin/login`
- **Headers:** `Content-Type: application/json`
- **Body:**
```json
{
  "email": "blog.editor@vakeelsetu.com",
  "password": "Editor@12345"
}
```
- **Tests Script (Postman):**
```javascript
pm.test("Status code is 200 OK", function () {
  pm.response.to.have.status(200);
});
const res = pm.response.json();
pm.test("Staff login returns both roles", function () {
  pm.expect(res.admin.roles).to.include("BLOG_EDITOR");
  pm.expect(res.admin.roles).to.include("LEAD_USER");
});
if (res.token) {
  pm.environment.set("staff_token", res.token);
}
```

---

#### Step 10: Staff Permission Enforcement Tests
- **Sub-test A (Allowed):** `GET {{base_url}}/api/admin/users` with `Bearer {{staff_token}}` → Returns `200 OK` (because `LEAD_USER` role grants `users:view`).
- **Sub-test B (Forbidden):** `POST {{base_url}}/api/admin/ipc` with `Bearer {{staff_token}}` → Returns `403 Forbidden` (`ipc:create` is not in `BLOG_EDITOR` or `LEAD_USER`).

---

#### Step 11: Assign Role to Client User (Expected: `400 Bad Request`)
- **Method:** `POST`
- **URL:** `{{base_url}}/api/admin/users/{{client_user_id}}/roles`
- **Headers:**
  - `Authorization: Bearer {{admin_token}}`
  - `Content-Type: application/json`
- **Body:**
```json
{
  "roleName": "LEAD_USER"
}
```
- **Tests Script (Postman):**
```javascript
pm.test("Status code is 400 Bad Request", function () {
  pm.response.to.have.status(400);
});
const res = pm.response.json();
pm.test("Correct error message returned", function () {
  pm.expect(res.message).to.eql("Roles can only be assigned to Admin Panel (staff) accounts. Clients and advocates cannot have roles.");
});
```

---

#### Step 12: Assign Role to Advocate User (Expected: `400 Bad Request`)
- **Method:** `POST`
- **URL:** `{{base_url}}/api/admin/users/{{advocate_id}}/roles`
- **Headers:**
  - `Authorization: Bearer {{admin_token}}`
  - `Content-Type: application/json`
- **Body:**
```json
{
  "roleName": "LEAD_USER"
}
```
- **Tests Script (Postman):**
```javascript
pm.test("Status code is 400 Bad Request", function () {
  pm.response.to.have.status(400);
});
const res = pm.response.json();
pm.test("Correct error message returned", function () {
  pm.expect(res.message).to.eql("Roles can only be assigned to Admin Panel (staff) accounts. Clients and advocates cannot have roles.");
});
```

---

#### Step 13: Client Details Verification
- **Method:** `GET`
- **URL:** `{{base_url}}/api/admin/users/{{client_user_id}}`
- **Headers:**
  - `Authorization: Bearer {{admin_token}}`
- **Tests Script (Postman):**
```javascript
pm.test("Status code is 200 OK", function () {
  pm.response.to.have.status(200);
});
const res = pm.response.json();
pm.test("rolesAllowed is false for clients", function () {
  pm.expect(res.user.rolesAllowed).to.be.false;
});
```

---

#### Step 14: Privilege Escalation Prevention (Staff Creating Staff with Roles)
- **Method:** `POST`
- **URL:** `{{base_url}}/api/admin/content-creators`
- **Headers:**
  - `Authorization: Bearer {{staff_token}}`
  - `Content-Type: application/json`
- **Body:**
```json
{
  "fullName": "Unauthorized Staff",
  "email": "unauthorized@vakeelsetu.com",
  "password": "Password@123",
  "roleNames": ["LEAD_USER"]
}
```
- **Tests Script (Postman):**
```javascript
pm.test("Status code is 403 Forbidden", function () {
  pm.response.to.have.status(403);
});
const res = pm.response.json();
pm.test("Rejection message indicates missing roles:manage permission", function () {
  pm.expect(res.message).to.eql("You need the roles:manage permission to assign roles.");
});
```

---

#### Step 15: Create Role with Reserved Name (Expected: `400 Bad Request`)
- **Method:** `POST`
- **URL:** `{{base_url}}/api/admin/roles`
- **Headers:**
  - `Authorization: Bearer {{admin_token}}`
  - `Content-Type: application/json`
- **Body:**
```json
{
  "name": "ADVOCATE",
  "displayName": "Advocate Role"
}
```
- **Tests Script (Postman):**
```javascript
pm.test("Status code is 400 Bad Request", function () {
  pm.response.to.have.status(400);
});
const res = pm.response.json();
pm.test("Validation error indicates role name is reserved", function () {
  pm.expect(JSON.stringify(res)).to.include("This role name is reserved.");
});
```

---

### 26.6 Non-Staff Role Cleanup Script Usage

To identify and remove legacy roles mistakenly assigned to clients or advocates:

1. **Dry Run (Read Only):**
   ```bash
   npm run cleanup:non-staff-roles
   ```
   Inspect the output table to review all detected non-staff assignments.

2. **Apply Cleanup (Deletes invalid rows):**
   ```bash
   npm run cleanup:non-staff-roles -- --apply
   ```
   Deletes the records from the `UserRole` table.

---

## 27. Admin Edit Advocate Profile & Rejected Profiles — Postman Guide

### 27.1 Overview
This guide covers the administrative workflow for editing advocate profiles and managing rejected advocate applications:
* **Who can edit:** Primary System Administrator (`ADMIN`, environment login) has full bypass access. Staff accounts require the dedicated `advocates:edit` RBAC permission.
* **Who can view rejected profiles:** Primary Admin or any staff account with the `advocates:view` permission (e.g. `LEAD_USER` role).
* **Approval Status Preservation:** Profile edits **never** alter `approvalStatus`. A `PENDING` profile remains `PENDING`, a `REJECTED` profile remains `REJECTED`, and an `APPROVED` profile remains `APPROVED`. Timestamps (`submittedForApprovalAt`, `approvedAt`, `rejectedAt`) and `rejectionReason` are completely preserved during edits.
* **Database Seeding:** Run `node prisma/seedRbac.js` once to ensure the new `advocates:edit` permission is created in the database.

---

### 27.2 Endpoint Reference Table

| Method | Endpoint | Required Permission | Purpose |
|---|---|---|---|
| `PATCH` | `/api/admin/advocates/:advocateId/profile` | `advocates:edit` | Admin edits advocate profile data (pending, rejected, or approved) |
| `GET` | `/api/admin/advocates/rejected` | `advocates:view` | Lists all rejected advocate profiles with rejection reason & date |
| `GET` | `/api/admin/advocates?approvalStatus=REJECTED` | `advocates:view` | Filters all advocates by approval status (`PENDING`, `APPROVED`, `REJECTED`) |
| `GET` | `/api/admin/advocates/:advocateId` | `advocates:view` | Detailed profile review including `rejectionReason` & timestamps |
| `PATCH` | `/api/admin/advocates/:advocateId/approve` | `advocates:approve` | Approves advocate profile (works directly on pending or rejected) |
| `PATCH` | `/api/admin/advocates/:advocateId/reject` | `advocates:reject` | Rejects advocate profile with reason |

---

### 27.3 Editable vs. Non-Editable Fields

| Field Category | Fields | Behavior & Rules |
|---|---|---|
| **Identity Fields (Admin-Only)** | `fullName`, `gender`, `barCouncilId` | Admin can correct spelling/typos or Bar Council ID. `barCouncilId` is validated for uniqueness across all other advocates. |
| **Professional Profile Fields** | `experienceYears`, `casesHandled`, `bestPracticeArea`, `topCourtPractised`, `practiceAreas` (array), `courtPractice` (array), `officeAddress`, `voiceCallPricePer15Min`, `videoCallPricePer15Min`, `offlineVisitingFee`, `officeVisitDurationMinutes`, `state`, `city`, `pincode`, `about` | Updated directly. Decimals are parsed safely; empty or non-existent fields are ignored. `officeVisitDurationMinutes` & `offlineVisitingFee` must both be set or both null. Note: `completeAddress` and legacy `ChargePerMinute` fields are rejected with 400. |
| **Supported Aliases** | `bio` (alias for `about`), `experience` (alias for `experienceYears`), `languages` (alias for `languagesSpoken`) | Fully supported for backward-compatibility with client/advocate self-service payloads. (Legacy per-minute charges `voiceCallChargePerMinute`, `videoCallChargePerMinute`, `voiceChargePerMinute`, `videoChargePerMinute` are retired and rejected with 400). |
| **Biography Word Count Rule** | `bio` / `about` | **Strictly enforced:** Must contain between **50 and 500 words** (evaluated via `validateBioWords`). |
| **STRICTLY NON-EDITABLE (Rejected with 400)** | `email`, `phone`, `aadhaarNumber`, `password`, `passwordHash`, `approvalStatus`, `status`, `callAvailability`, `deletionStatus`, `isOnline`, `lastSeenAt`, `averageRating`, `totalReviews`, `profilePhotoUrl`, `latitude`, `longitude` | Zod `.strict()` rejects any unknown or un-editable keys with an unrecognized key error. Identity verification and status flags have dedicated lifecycles. |

---

### 27.4 Request & Response Samples

#### 1. Edit Advocate Profile (`PATCH /api/admin/advocates/:advocateId/profile`)
**Request Body:**
```json
{
  "experienceYears": 6,
  "bestPracticeArea": "Criminal Law",
  "practiceAreas": ["Criminal Law", "Family Law"],
  "bio": "Advocate Rahul Mehta is a seasoned legal professional with extensive experience in criminal litigation, corporate compliance, and constitutional matters across higher courts in India. He has successfully represented clients in numerous complex cases, ensuring strategic advocacy and dedicated representation with the highest ethical standards across multiple legal jurisdictions and regional forums."
}
```

**Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Advocate profile updated successfully by admin",
  "data": {
    "id": "advocate-uuid",
    "name": "Adv. Rahul Mehta",
    "fullName": "Adv. Rahul Mehta",
    "email": "rahul@example.com",
    "phone": "9876543210",
    "barId": "D/1234/2015",
    "barCouncilId": "D/1234/2015",
    "gender": "Male",
    "experience": 6,
    "experienceYears": 6,
    "bestPracticeArea": "Criminal Law",
    "lawType": "Criminal Law",
    "practiceAreas": ["Criminal Law", "Family Law"],
    "about": "Advocate Rahul Mehta is a seasoned legal professional...",
    "state": "Delhi",
    "city": "New Delhi",
    "pincode": "110001",
    "approvalStatus": "PENDING",
    "submittedForApprovalAt": "2026-10-10T09:00:00.000Z",
    "rejectionReason": null,
    "approvedAt": null,
    "accountStatus": "ACTIVE",
    "callAvailability": false,
    "createdAt": "2026-10-01T10:00:00.000Z",
    "updatedAt": "2026-10-12T13:15:00.000Z"
  },
  "advocate": {
    "id": "advocate-uuid",
    "name": "Adv. Rahul Mehta",
    "fullName": "Adv. Rahul Mehta",
    "email": "rahul@example.com",
    "phone": "9876543210",
    "barId": "D/1234/2015",
    "barCouncilId": "D/1234/2015",
    "experience": 6,
    "experienceYears": 6,
    "bestPracticeArea": "Criminal Law",
    "lawType": "Criminal Law",
    "approvalStatus": "PENDING",
    "accountStatus": "ACTIVE"
  },
  "changedFields": [
    {
      "field": "experienceYears",
      "oldValue": 3,
      "newValue": 6
    },
    {
      "field": "about",
      "oldValue": "Old biography...",
      "newValue": "Advocate Rahul Mehta is a seasoned legal professional..."
    }
  ]
}
```

#### 2. List Rejected Advocates (`GET /api/admin/advocates/rejected`)
**Response (`200 OK`):**
```json
{
  "success": true,
  "data": [
    {
      "id": "advocate-uuid",
      "name": "Adv. Suresh Verma",
      "fullName": "Adv. Suresh Verma",
      "email": "suresh.verma@example.com",
      "phone": "9876543299",
      "barId": "UP/5432/2018",
      "barCouncilId": "UP/5432/2018",
      "profileImage": "https://res.cloudinary.com/.../profile.jpg",
      "profilePhotoUrl": "https://res.cloudinary.com/.../profile.jpg",
      "lawType": "Family Law",
      "bestPracticeArea": "Family Law",
      "experience": 5,
      "experienceYears": 5,
      "city": "Lucknow",
      "state": "Uttar Pradesh",
      "pincode": "226001",
      "approvalStatus": "REJECTED",
      "rejectionReason": "Bar Council ID does not match certificate",
      "rejectedAt": "2026-10-12T06:00:00.000Z",
      "rejectedById": "admin",
      "submittedForApprovalAt": "2026-10-10T09:00:00.000Z",
      "accountStatus": "ACTIVE",
      "callAvailability": false,
      "createdAt": "2026-10-01T10:00:00.000Z"
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 1,
    "totalPages": 1
  }
}
```

---

### 27.5 Error Response Reference Table

| Case | Status | Message / Error Format |
|---|---|---|
| Validation failure (e.g. bio < 50 words) | `400 Bad Request` | `{"success": false, "message": "Bio must contain at least 50 words."}` |
| Unknown or non-editable field (`email`, `phone`, `approvalStatus`, ...) | `400 Bad Request` | `{"success": false, "message": "Unrecognized key(s) in object: 'email'"}` |
| Empty body (`{}`) | `400 Bad Request` | `{"success": false, "message": "Provide at least one field to update."}` |
| Duplicate Bar Council ID | `400 Bad Request` | `{"success": false, "message": "Bar Council ID is already registered to another advocate."}` |
| Advocate not found | `404 Not Found` | `{"success": false, "message": "Advocate not found"}` |
| Invalid `approvalStatus` filter query | `400 Bad Request` | `{"success": false, "message": "Invalid approvalStatus. Allowed: PENDING, APPROVED, REJECTED"}` |
| Missing permission | `403 Forbidden` | `{"success": false, "message": "Access forbidden. Insufficient permissions."}` |
| No token provided | `401 Unauthorized` | `{"success": false, "message": "Authentication required. Please login."}` |

---

### 27.6 Postman Environment Variables

| Variable Name | Description | Example / Populated By |
|---|---|---|
| `base_url` | Base URL of the backend API | `http://localhost:5000` |
| `admin_email` | Primary Admin email | `admin@example.com` |
| `admin_password` | Primary Admin password | `1234567` |
| `admin_token` | JWT returned on admin login | Step 1 script |
| `pending_advocate_id` | ID of advocate in pending approval queue | Step 2 script |
| `rejected_advocate_id` | ID of rejected advocate | Step 11 script |
| `other_bar_council_id` | Existing Bar Council ID of another advocate | Populated manually or test runner |
| `staff_token` | JWT token of staff with `LEAD_USER` role | Step 17 test |
| `advocate_token` | JWT token of an advocate | Step 18 test |

---

### 27.7 Step-by-Step 18-Step Postman Workflow

#### Step 1: Admin Login
- **Method:** `POST`
- **URL:** `{{base_url}}/api/admin/login`
- **Headers:** `Content-Type: application/json`
- **Body:**
```json
{
  "email": "{{admin_email}}",
  "password": "{{admin_password}}"
}
```
- **Tests Script:**
```javascript
pm.test("Status code is 200 OK", () => pm.response.to.have.status(200));
const res = pm.response.json();
pm.environment.set("admin_token", res.token);
```

---

#### Step 2: Get Pending Advocates Queue
- **Method:** `GET`
- **URL:** `{{base_url}}/api/admin/advocates/pending`
- **Headers:** `Authorization: Bearer {{admin_token}}`
- **Tests Script:**
```javascript
pm.test("Status code is 200 OK", () => pm.response.to.have.status(200));
const res = pm.response.json();
pm.expect(res.data).to.be.an("array").that.is.not.empty;
pm.environment.set("pending_advocate_id", res.data[0].id);
```

---

#### Step 3: Review Advocate Details
- **Method:** `GET`
- **URL:** `{{base_url}}/api/admin/advocates/{{pending_advocate_id}}`
- **Headers:** `Authorization: Bearer {{admin_token}}`
- **Tests Script:**
```javascript
pm.test("Status code is 200 OK", () => pm.response.to.have.status(200));
const res = pm.response.json();
pm.expect(res.data.id).to.eql(pm.environment.get("pending_advocate_id"));
```

---

#### Step 4: Admin Edits Pending Profile (Success)
- **Method:** `PATCH`
- **URL:** `{{base_url}}/api/admin/advocates/{{pending_advocate_id}}/profile`
- **Headers:**
  - `Authorization: Bearer {{admin_token}}`
  - `Content-Type: application/json`
- **Body:**
```json
{
  "experienceYears": 6,
  "bestPracticeArea": "Criminal Law",
  "practiceAreas": ["Criminal Law", "Family Law"],
  "bio": "Advocate Rahul Mehta is a seasoned legal professional with extensive experience in criminal litigation, corporate compliance, and constitutional matters across higher courts in India. He has successfully represented clients in numerous complex cases, ensuring strategic advocacy and dedicated representation with the highest ethical standards across multiple legal jurisdictions and regional forums."
}
```
- **Tests Script:**
```javascript
pm.test("Status code is 200 OK", () => pm.response.to.have.status(200));
const res = pm.response.json();
pm.expect(res.data.approvalStatus).to.eql("PENDING");
pm.expect(res.changedFields).to.be.an("array");
```

---

#### Step 5: Edit with Short Bio (Expected: `400 Bad Request`)
- **Method:** `PATCH`
- **URL:** `{{base_url}}/api/admin/advocates/{{pending_advocate_id}}/profile`
- **Headers:**
  - `Authorization: Bearer {{admin_token}}`
  - `Content-Type: application/json`
- **Body:**
```json
{
  "bio": "Too short bio."
}
```
- **Tests Script:**
```javascript
pm.test("Status code is 400 Bad Request", () => pm.response.to.have.status(400));
const res = pm.response.json();
pm.expect(JSON.stringify(res)).to.include("Bio must contain at least 50 words.");
```

---

#### Step 6: Edit with Non-Editable Field (Expected: `400 Bad Request`)
- **Method:** `PATCH`
- **URL:** `{{base_url}}/api/admin/advocates/{{pending_advocate_id}}/profile`
- **Headers:**
  - `Authorization: Bearer {{admin_token}}`
  - `Content-Type: application/json`
- **Body:**
```json
{
  "email": "malicious@update.com"
}
```
- **Tests Script:**
```javascript
pm.test("Status code is 400 Bad Request", () => pm.response.to.have.status(400));
const res = pm.response.json();
pm.expect(JSON.stringify(res)).to.include("Unrecognized key(s) in object: 'email'");
```

---

#### Step 7: Edit with Empty Body (Expected: `400 Bad Request`)
- **Method:** `PATCH`
- **URL:** `{{base_url}}/api/admin/advocates/{{pending_advocate_id}}/profile`
- **Headers:**
  - `Authorization: Bearer {{admin_token}}`
  - `Content-Type: application/json`
- **Body:**
```json
{}
```
- **Tests Script:**
```javascript
pm.test("Status code is 400 Bad Request", () => pm.response.to.have.status(400));
const res = pm.response.json();
pm.expect(res.message).to.eql("Provide at least one field to update.");
```

---

#### Step 8: Edit with Duplicate Bar Council ID (Expected: `400 Bad Request`)
- **Method:** `PATCH`
- **URL:** `{{base_url}}/api/admin/advocates/{{pending_advocate_id}}/profile`
- **Headers:**
  - `Authorization: Bearer {{admin_token}}`
  - `Content-Type: application/json`
- **Body:**
```json
{
  "barCouncilId": "{{other_bar_council_id}}"
}
```
- **Tests Script:**
```javascript
pm.test("Status code is 400 Bad Request", () => pm.response.to.have.status(400));
const res = pm.response.json();
pm.expect(res.message).to.eql("Bar Council ID is already registered to another advocate.");
```

---

#### Step 9: Edit Non-Existent Advocate (Expected: `404 Not Found`)
- **Method:** `PATCH`
- **URL:** `{{base_url}}/api/admin/advocates/00000000-0000-0000-0000-000000000000/profile`
- **Headers:**
  - `Authorization: Bearer {{admin_token}}`
  - `Content-Type: application/json`
- **Body:**
```json
{
  "experienceYears": 10
}
```
- **Tests Script:**
```javascript
pm.test("Status code is 404 Not Found", () => pm.response.to.have.status(404));
const res = pm.response.json();
pm.expect(res.message).to.eql("Advocate not found");
```

---

#### Step 10: Approve Edited Profile & Verify Public View
- **Method:** `PATCH`
- **URL:** `{{base_url}}/api/admin/advocates/{{pending_advocate_id}}/approve`
- **Headers:**
  - `Authorization: Bearer {{admin_token}}`
  - `Content-Type: application/json`
- **Body:** `{}`
- **Tests Script:**
```javascript
pm.test("Status code is 200 OK", () => pm.response.to.have.status(200));
const res = pm.response.json();
pm.expect(res.data.approvalStatus).to.eql("APPROVED");
```

---

#### Step 11: Reject an Advocate Profile
- **Method:** `PATCH`
- **URL:** `{{base_url}}/api/admin/advocates/{{pending_advocate_2_id}}/reject`
- **Headers:**
  - `Authorization: Bearer {{admin_token}}`
  - `Content-Type: application/json`
- **Body:**
```json
{
  "reason": "Bar Council ID does not match certificate"
}
```
- **Tests Script:**
```javascript
pm.test("Status code is 200 OK", () => pm.response.to.have.status(200));
const res = pm.response.json();
pm.expect(res.data.approvalStatus).to.eql("REJECTED");
pm.environment.set("rejected_advocate_id", res.data.id);
```

---

#### Step 12: List Rejected Advocates
- **Method:** `GET`
- **URL:** `{{base_url}}/api/admin/advocates/rejected`
- **Headers:** `Authorization: Bearer {{admin_token}}`
- **Tests Script:**
```javascript
pm.test("Status code is 200 OK", () => pm.response.to.have.status(200));
const res = pm.response.json();
const found = res.data.find(a => a.id === pm.environment.get("rejected_advocate_id"));
pm.expect(found).to.not.be.undefined;
pm.expect(found.rejectionReason).to.eql("Bar Council ID does not match certificate");
pm.expect(found.rejectedAt).to.not.be.null;
```

---

#### Step 13: Search and Paginate Rejected Advocates
- **Method:** `GET`
- **URL:** `{{base_url}}/api/admin/advocates/rejected?search=Rahul&page=1&limit=10`
- **Headers:** `Authorization: Bearer {{admin_token}}`
- **Tests Script:**
```javascript
pm.test("Status code is 200 OK", () => pm.response.to.have.status(200));
const res = pm.response.json();
pm.expect(res.pagination).to.have.property("totalPages");
```

---

#### Step 14: Filter All Advocates by Approval Status
- **Sub-test A (Allowed):** `GET {{base_url}}/api/admin/advocates?approvalStatus=REJECTED` with `Bearer {{admin_token}}` → Returns `200 OK`, each item has `approvalStatus: 'REJECTED'` and `rejectedAt`.
- **Sub-test B (Invalid query):** `GET {{base_url}}/api/admin/advocates?approvalStatus=WRONG` with `Bearer {{admin_token}}` → Returns `400 Bad Request` (`Invalid approvalStatus. Allowed: PENDING, APPROVED, REJECTED`).

---

#### Step 15: View Rejected Advocate Detail
- **Method:** `GET`
- **URL:** `{{base_url}}/api/admin/advocates/{{rejected_advocate_id}}`
- **Headers:** `Authorization: Bearer {{admin_token}}`
- **Tests Script:**
```javascript
pm.test("Status code is 200 OK", () => pm.response.to.have.status(200));
const res = pm.response.json();
pm.expect(res.data.approvalStatus).to.eql("REJECTED");
pm.expect(res.data.rejectionReason).to.eql("Bar Council ID does not match certificate");
```

---

#### Step 16: Admin Edits Rejected Profile & Approves
1. **Edit profile data:** `PATCH {{base_url}}/api/admin/advocates/{{rejected_advocate_id}}/profile` with updated `barCouncilId` and bio → Returns `200 OK`, `approvalStatus` stays `"REJECTED"`.
2. **Approve directly:** `PATCH {{base_url}}/api/admin/advocates/{{rejected_advocate_id}}/approve` → Returns `200 OK`, `approvalStatus` becomes `"APPROVED"`.
3. **Queue removal:** `GET {{base_url}}/api/admin/advocates/rejected` → Advocate is no longer listed in the rejected queue.

---

#### Step 17: Staff Account Permission Check (`LEAD_USER`)
- **Sub-test A (Allowed view):** `GET {{base_url}}/api/admin/advocates/rejected` with `Bearer {{staff_token}}` (`LEAD_USER` role having `advocates:view`) → Returns `200 OK`.
- **Sub-test B (Forbidden edit):** `PATCH {{base_url}}/api/admin/advocates/{{pending_advocate_id}}/profile` with `Bearer {{staff_token}}` → Returns `403 Forbidden` (`Access forbidden. Insufficient permissions.`).

---

#### Step 18: Advocate Role Block
- **Method:** `PATCH`
- **URL:** `{{base_url}}/api/admin/advocates/{{pending_advocate_id}}/profile`
- **Headers:** `Authorization: Bearer {{advocate_token}}`
- **Body:** `{ "experienceYears": 10 }`
- **Tests Script:**
```javascript
pm.test("Status code is 403 Forbidden", () => pm.response.to.have.status(403));
```

---

## 28. Help Requests in Admin Panel (RBAC) — Postman Guide

### 28.1 Overview
The Help Requests administration system allows the platform's Main Administrator and designated back-office Staff to manage user inquiries and support concerns:
- **Main Administrator**: Has full unrestricted access to view, filter, and respond to all help requests (bypasses specific permissions).
- **Staff Accounts (`ContentCreator`)**: Granted access through granular RBAC permissions:
  - `help:view`: Allows viewing the help request list (`GET /api/admin/help`) and individual details (`GET /api/admin/help/:id`).
  - `help:respond`: Allows replying to tickets and updating their status (`PATCH /api/admin/help/:id`).
- **Pre-Seeded Role (`SUPPORT_EXECUTIVE`)**: An out-of-the-box system role possessing both `help:view` and `help:respond` permissions.
- **Auditing**: Every staff or admin reply records the responder's ID, type (`ADMIN` or `CONTENT_CREATOR`), and name (`respondedById`, `respondedByType`, `respondedByName`). These internal audit details are strictly stripped from public self-service lookups.
- **Seeding**: Ensure default permissions and roles are initialized:
  ```bash
  node prisma/seedRbac.js
  ```

---

### 28.2 Endpoint Reference Table

| Method | Endpoint | Auth | Permission | Purpose |
|---|---|---|---|---|
| `POST` | `/api/help` | None (Public) | None | Submit a public help concern |
| `POST` | `/api/help/lookup` | None (Public) | None | Self-service status lookup by `referenceId` + `email` |
| `GET` | `/api/admin/help` | Bearer Token | `help:view` | List, filter, search help requests, and retrieve status counts |
| `GET` | `/api/admin/help/:id` | Bearer Token | `help:view` | Get ticket details including responder audit information |
| `PATCH` | `/api/admin/help/:id` | Bearer Token | `help:respond` | Reply to help request and update status |
| `POST` | `/api/admin/roles` | Bearer Token | `roles:manage` | Create a custom role (e.g. `HELP_VIEWER`) |
| `PUT` | `/api/admin/roles/:id` | Bearer Token | `roles:manage` | Update a custom role and its permissions |
| `POST` | `/api/admin/roles/:id/permissions` | Bearer Token | `roles:manage` | Assign permissions to an existing role |
| `POST` | `/api/admin/content-creators` | Bearer Token | `content_creators:create` | Create a staff account with roles |
| `PUT` | `/api/admin/content-creators/:id/roles` | Bearer Token | `roles:manage` | Update roles assigned to a staff account |

---

### 28.3 How to Grant Help Access to Someone (3 Ways)

1. **Assign Seeded `SUPPORT_EXECUTIVE` Role**:
   Create a new staff member or update an existing account with `roleNames: ["SUPPORT_EXECUTIVE"]`.
2. **Create a Custom Role**:
   Create a role (e.g., `HELP_VIEWER` for read-only access with `permissionCodes: ["help:view"]`, or `SUPPORT_LEAD` with `["help:view", "help:respond"]`) via `POST /api/admin/roles`, and assign it to the staff member.
3. **Add Permissions to an Existing Role**:
   Grant permissions to any existing role via `POST /api/admin/roles/:id/permissions` with `{ "permissionCodes": ["help:view", "help:respond"] }`.

---

### 28.4 Error Responses Table

| Case | Status | Response Body |
|---|---|---|
| No token provided | `401 Unauthorized` | `{"success": false, "message": "Authentication required. Please login."}` |
| Missing permission | `403 Forbidden` | `{"success": false, "message": "Access forbidden. Insufficient permissions."}` |
| Help request not found | `404 Not Found` | `{"success": false, "message": "Help request not found."}` |
| Invalid response/status | `400 Bad Request` | Zod validation error message |
| Old `x-admin-secret` header alone (no token) | `401 Unauthorized` | `{"success": false, "message": "Authentication required. Please login."}` |
| User or Advocate token attempting admin help | `403 Forbidden` | `{"success": false, "message": "Access forbidden. Insufficient permissions."}` |

---

### 28.5 Postman Environment Variables

| Variable | Description | Example / Populated At |
|---|---|---|
| `base_url` | API base address | `http://localhost:5000` |
| `admin_token` | Main Administrator JWT token | Populated at Step 2 |
| `support_token` | Support Executive staff JWT | Populated at Step 7 |
| `viewer_token` | Read-only Support Viewer JWT | Populated at Step 10 |
| `content_token` | Content Creator staff JWT (without help permissions) | Pre-existing or created staff account |
| `user_token` | Normal Client/User JWT | Pre-existing user account |
| `help_id` | Database UUID of the help ticket | Populated at Step 3 |
| `reference_id` | Public reference ID (e.g. `VKLS-XXXXXX`) | Populated at Step 1 |

---

### 28.6 Step-by-Step 16-Step Postman Workflow

#### Step 1: Submit Public Help Request
- **Method:** `POST`
- **URL:** `{{base_url}}/api/help`
- **Headers:** `Content-Type: application/json`
- **Body:**
```json
{
  "name": "Arjun Sharma",
  "email": "arjun.sharma@example.com",
  "phoneNumber": "9876543210",
  "concern": "I am experiencing difficulty verifying my Aadhaar identity during registration."
}
```
- **Tests Script:**
```javascript
pm.test("Status code is 201 Created", () => pm.response.to.have.status(201));
const res = pm.response.json();
pm.expect(res.success).to.be.true;
pm.expect(res.referenceId).to.match(/^VKLS-[A-Z0-9]{6}$/);
pm.environment.set("reference_id", res.referenceId);
```

---

#### Step 2: Main Admin Login
- **Method:** `POST`
- **URL:** `{{base_url}}/api/admin/login`
- **Headers:** `Content-Type: application/json`
- **Body:**
```json
{
  "email": "admin@vakeelsetu.com",
  "password": "AdminPassword123!"
}
```
- **Tests Script:**
```javascript
pm.test("Status code is 200 OK", () => pm.response.to.have.status(200));
const res = pm.response.json();
pm.expect(res.success).to.be.true;
pm.environment.set("admin_token", res.token);
```

---

#### Step 3: Admin Lists Help Requests & Checks Counts
- **Method:** `GET`
- **URL:** `{{base_url}}/api/admin/help`
- **Headers:** `Authorization: Bearer {{admin_token}}`
- **Tests Script:**
```javascript
pm.test("Status code is 200 OK", () => pm.response.to.have.status(200));
const res = pm.response.json();
pm.expect(res.success).to.be.true;
pm.expect(res.counts).to.have.property("total");
pm.expect(res.counts).to.have.property("OPEN");
pm.expect(res.helpRequests.length).to.be.above(0);

const target = res.helpRequests.find(r => r.referenceId === pm.environment.get("reference_id"));
if (target) {
  pm.environment.set("help_id", target.id);
} else {
  pm.environment.set("help_id", res.helpRequests[0].id);
}
```

---

#### Step 4: Admin Filters & Searches Help Requests
- **Method:** `GET`
- **URL:** `{{base_url}}/api/admin/help?status=OPEN&search=Arjun&page=1&limit=10`
- **Headers:** `Authorization: Bearer {{admin_token}}`
- **Tests Script:**
```javascript
pm.test("Status code is 200 OK", () => pm.response.to.have.status(200));
const res = pm.response.json();
pm.expect(res.success).to.be.true;
pm.expect(res.pagination.limit).to.eql(10);
```

---

#### Step 5: Admin Gets Ticket Details
- **Method:** `GET`
- **URL:** `{{base_url}}/api/admin/help/{{help_id}}`
- **Headers:** `Authorization: Bearer {{admin_token}}`
- **Tests Script:**
```javascript
pm.test("Status code is 200 OK", () => pm.response.to.have.status(200));
const res = pm.response.json();
pm.expect(res.success).to.be.true;
pm.expect(res.helpRequest.id).to.eql(pm.environment.get("help_id"));
```

---

#### Step 6: Create Staff Account with `SUPPORT_EXECUTIVE` Role
- **Method:** `POST`
- **URL:** `{{base_url}}/api/admin/content-creators`
- **Headers:** `Authorization: Bearer {{admin_token}}`, `Content-Type: application/json`
- **Body:**
```json
{
  "fullName": "Support Exec User",
  "email": "support.exec@vakeelsetu.com",
  "password": "Password123!",
  "roleNames": ["SUPPORT_EXECUTIVE"]
}
```
- **Tests Script:**
```javascript
pm.test("Status code is 201 Created or 409 Conflict if exists", () => {
  pm.expect([201, 409]).to.include(pm.response.code);
});
```

---

#### Step 7: Support Staff Login
- **Method:** `POST`
- **URL:** `{{base_url}}/api/admin/login`
- **Headers:** `Content-Type: application/json`
- **Body:**
```json
{
  "email": "support.exec@vakeelsetu.com",
  "password": "Password123!"
}
```
- **Tests Script:**
```javascript
pm.test("Status code is 200 OK", () => pm.response.to.have.status(200));
const res = pm.response.json();
pm.expect(res.admin.permissions).to.include("help:view");
pm.expect(res.admin.permissions).to.include("help:respond");
pm.environment.set("support_token", res.token);
```

---

#### Step 8: Support Staff Views Help Requests
- **Method:** `GET`
- **URL:** `{{base_url}}/api/admin/help`
- **Headers:** `Authorization: Bearer {{support_token}}`
- **Tests Script:**
```javascript
pm.test("Status code is 200 OK", () => pm.response.to.have.status(200));
const res = pm.response.json();
pm.expect(res.success).to.be.true;
```

---

#### Step 9: Support Staff Responds to Request
- **Method:** `PATCH`
- **URL:** `{{base_url}}/api/admin/help/{{help_id}}`
- **Headers:** `Authorization: Bearer {{support_token}}`, `Content-Type: application/json`
- **Body:**
```json
{
  "response": "We have verified your query and our team is actively investigating the Aadhaar gateway.",
  "status": "IN_PROGRESS"
}
```
- **Tests Script:**
```javascript
pm.test("Status code is 200 OK", () => pm.response.to.have.status(200));
const res = pm.response.json();
pm.expect(res.success).to.be.true;
pm.expect(res.helpRequest.status).to.eql("IN_PROGRESS");
pm.expect(res.helpRequest.respondedByType).to.eql("CONTENT_CREATOR");
pm.expect(res.helpRequest.respondedByName).to.eql("Support Exec User");
```

---

#### Step 10: Create Read-Only `HELP_VIEWER` Role & Staff Account
1. **Create Role**: `POST {{base_url}}/api/admin/roles` with `Bearer {{admin_token}}`:
   ```json
   {
     "name": "HELP_VIEWER",
     "displayName": "Help Viewer",
     "description": "Read-only access to help requests",
     "permissionCodes": ["help:view"]
   }
   ```
2. **Create Staff Member**: `POST {{base_url}}/api/admin/content-creators` with `Bearer {{admin_token}}`:
   ```json
   {
     "fullName": "Help Viewer User",
     "email": "help.viewer@vakeelsetu.com",
     "password": "Password123!",
     "roleNames": ["HELP_VIEWER"]
   }
   ```
3. **Login Staff Member**: `POST {{base_url}}/api/admin/login` with email `help.viewer@vakeelsetu.com` → save token as `viewer_token`.

---

#### Step 11: Help Viewer Can View But Cannot Respond
- **Sub-test A (Allowed View):**
  - `GET {{base_url}}/api/admin/help` with `Authorization: Bearer {{viewer_token}}` → Returns `200 OK`.
- **Sub-test B (Forbidden Respond):**
  - `PATCH {{base_url}}/api/admin/help/{{help_id}}` with `Authorization: Bearer {{viewer_token}}` and body `{ "response": "Attempt", "status": "RESOLVED" }` → Returns `403 Forbidden` (`{"success": false, "message": "Access forbidden. Insufficient permissions."}`).

---

#### Step 12: Content Creator Without Help Permission Blocked
- **Method:** `GET`
- **URL:** `{{base_url}}/api/admin/help`
- **Headers:** `Authorization: Bearer {{content_token}}`
- **Tests Script:**
```javascript
pm.test("Status code is 403 Forbidden", () => pm.response.to.have.status(403));
const res = pm.response.json();
pm.expect(res.message).to.eql("Access forbidden. Insufficient permissions.");
```

---

#### Step 13: Admin Resolves Ticket
- **Method:** `PATCH`
- **URL:** `{{base_url}}/api/admin/help/{{help_id}}`
- **Headers:** `Authorization: Bearer {{admin_token}}`, `Content-Type: application/json`
- **Body:**
```json
{
  "response": "The Aadhaar verification gateway glitch has been completely resolved. You may retry now.",
  "status": "RESOLVED"
}
```
- **Tests Script:**
```javascript
pm.test("Status code is 200 OK", () => pm.response.to.have.status(200));
const res = pm.response.json();
pm.expect(res.helpRequest.status).to.eql("RESOLVED");
pm.expect(res.helpRequest.respondedByType).to.eql("ADMIN");
pm.expect(res.helpRequest.respondedByName).to.eql("System Administrator");
```

---

#### Step 14: Public Self-Service Lookup Verifies Status & Omits Responder Details
- **Method:** `POST`
- **URL:** `{{base_url}}/api/help/lookup`
- **Headers:** `Content-Type: application/json`
- **Body:**
```json
{
  "referenceId": "{{reference_id}}",
  "email": "arjun.sharma@example.com"
}
```
- **Tests Script:**
```javascript
pm.test("Status code is 200 OK", () => pm.response.to.have.status(200));
const res = pm.response.json();
pm.expect(res.success).to.be.true;
pm.expect(res.helpRequest.status).to.eql("RESOLVED");
pm.expect(res.helpRequest.response).to.include("completely resolved");

// Verify internal responder audit fields are NOT exposed publicly
pm.expect(res.helpRequest).to.not.have.property("respondedById");
pm.expect(res.helpRequest).to.not.have.property("respondedByType");
pm.expect(res.helpRequest).to.not.have.property("respondedByName");
```

---

#### Step 15: Legacy `x-admin-secret` Header Alone Returns 401
- **Method:** `GET`
- **URL:** `{{base_url}}/api/admin/help`
- **Headers:** `x-admin-secret: super-admin-secret`
- **Tests Script:**
```javascript
pm.test("Status code is 401 Unauthorized", () => pm.response.to.have.status(401));
const res = pm.response.json();
pm.expect(res.message).to.eql("Authentication required. Please login.");
```

---

#### Step 16: Regular User or Advocate Token Blocked with 403
- **Method:** `GET`
- **URL:** `{{base_url}}/api/admin/help`
- **Headers:** `Authorization: Bearer {{user_token}}`
- **Tests Script:**
```javascript
pm.test("Status code is 403 Forbidden", () => pm.response.to.have.status(403));
const res = pm.response.json();
pm.expect(res.message).to.eql("Access forbidden. Insufficient permissions.");
```

---

## 29. Consultancy Payments (Razorpay) — Postman & Test Guide

### 1. Overview & Architecture
VakeelSetu implements a **Pay First, Request Created Second** architecture for all legal consultancy bookings.
A `ConsultancyRequest` record is created in the database **only after** payment capture is confirmed by Razorpay.

#### Flow Diagram:
```
[User App / Web] ──────── 1. POST /checkout ────────► [Backend API]
      │                                                     │ Creates Razorpay Order
      │                                                     ▼
      ◄───────── 2. Returns checkoutId & order_id ─────────
      │
      ▼ Opens Razorpay Modal
[Razorpay Checkout] ─── User Pays via UPI/Card ───► [Razorpay Core]
      │                                                     │
      ├─── 3. Popup callback: POST /checkout/verify ───────►│ 4. Webhook:
      │         (with order_id, payment_id, sig)            │    payment.captured
      │                                                     ▼
      ▼                                             [syncPaymentFromRazorpay]
[User receives 200 PAID & Consultancy created] ◄──── (Row lock: SELECT FOR UPDATE)
```

#### Core Business Rules:
1. **Packages & Pricing:** Fixed rates decided strictly by server from `src/config/consultancyPricing.js`:
   - `CALL`: 15 mins = ₹199 (19900 paise), 30 mins = ₹499 (49900 paise)
   - `VIDEO_CALL`: 15 mins = ₹499 (49900 paise), 30 mins = ₹899 (89900 paise)
2. **Account:** Direct settlement to company Razorpay account. Test mode enabled for development.
3. **Refund Rule:** If consultancy call is **not COMPLETED within 7 working days** (Mon–Sat, excluding configured company holidays), payment becomes **refund-eligible**.
4. **Idempotency:** State synchronizer `syncPaymentFromRazorpay` runs safely across user verify requests, webhooks, and background cron jobs. Duplicate captured attempts on the same checkout order are **automatically refunded** in full and marked `DUPLICATE_REFUNDED`.
5. **Human-Readable Booking ID (`bookingId`):** When payment is captured and `ConsultancyRequest` is created inside the transaction, a unique human-readable booking reference is generated:
   - **Format:** `VSB-<YYYY><MonthLetter><6 random chars>`
   - **Timezone:** Year and month derived from creation time in `Asia/Kolkata` (IST), not UTC.
   - **MonthLetter:** `A=Jan, B=Feb, C=Mar, D=Apr, E=May, F=Jun, G=Jul, H=Aug, I=Sep, J=Oct, K=Nov, L=Dec`.
   - **Random Part:** 6 characters selected from unambiguous 32-character set `"ABCDEFGHJKLMNPQRSTUVWXYZ23456789"` (excluding confusing characters `0`, `O`, `1`, `I`) using `crypto.randomInt`.
   - **Collision Handling:** On a unique-constraint collision (`P2002`), system automatically regenerates and retries up to 5 times inside the transaction.
   - **Example:** `VSB-2026J5TW7HN` (October 2026).

---

### 2. Environment Variables & Razorpay Setup

#### Environment Configuration:
| Variable | Default | Description |
|---|---|---|
| `RAZORPAY_KEY_ID` | — | Razorpay Public Key ID (e.g. `rzp_test_...`) |
| `RAZORPAY_KEY_SECRET` | — | Razorpay Secret Key (never returned or logged) |
| `RAZORPAY_WEBHOOK_SECRET` | — | Webhook secret for HMAC SHA-256 signature validation |
| `PAYMENTS_ENABLED` | `false` | `true` enforces checkout; `false` keeps old free flow |
| `PAYMENT_CHECKOUT_TTL_MINUTES`| `30` | Minutes before an uncompleted checkout order expires |
| `REFUND_WORKING_DAYS` | `7` | Working days SLA before payment is eligible for refund |
| `COMPANY_WORKING_WEEKDAYS` | `1,2,3,4,5,6` | Working days (Mon–Sat = 1..6, Sun = 0) |
| `COMPANY_HOLIDAYS` | `""` | Comma-separated `YYYY-MM-DD` public holidays |
| `AUTO_REFUND_ENABLED` | `false` | When `true`, cron automatically executes eligible refunds |
| `CRON_SECRET` | — | Bearer token authenticating Vercel / external cron calls |
| `PAYMENT_TIMEZONE` | `Asia/Kolkata`| Timezone for day boundary calculation (IST) |
| `BOOKING_ID_FORMAT` | `"VSB-{YYYY}{MONTH_LETTER}{RAND6}"` | Configurable template for generated booking IDs |
| `ID_TIMEZONE` | `Asia/Kolkata` | Timezone for ID date tokens (`{YYYY}`, `{YY}`, `{MM}`, `{DD}`, `{MONTH_LETTER}`) |
| `ID_RANDOM_CHARSET` | `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` | 32-character set with ambiguous characters (`0/O/1/I`) omitted |

#### Razorpay Dashboard Setup (Test Mode):
1. Navigate to **Settings -> API Keys** -> Generate Test Key (`RAZORPAY_KEY_ID` & `RAZORPAY_KEY_SECRET`).
2. Navigate to **Settings -> Configuration** -> Enable **Auto Capture**.
3. Navigate to **Settings -> Webhooks** -> Add New Webhook:
   - **Webhook URL:** `https://<YOUR_BACKEND_DOMAIN>/api/payments/razorpay/webhook`
   - **Secret:** Enter your `RAZORPAY_WEBHOOK_SECRET`
   - **Events to enable:**
     - `payment.authorized`
     - `payment.captured`
     - `payment.failed`
     - `order.paid`
     - `refund.processed`
     - `refund.failed`

---

### 3. Endpoints Matrix

| Method | Endpoint | Auth | Permission | Purpose |
|---|---|---|---|---|
| `POST` | `/api/user/consultancy/checkout` | Bearer Token | `USER` role | Create or reuse checkout order |
| `POST` | `/api/user/consultancy/checkout/verify` | Bearer Token | `USER` role | Verify HMAC signature & sync payment |
| `GET` | `/api/user/consultancy/checkout/:checkoutId/status` | Bearer Token | `USER` role | Poll checkout payment status |
| `GET` | `/api/user/payments` | Bearer Token | `USER` role | List user's payment history |
| `POST` | `/api/payments/razorpay/webhook` | None (Public) | Cryptographic HMAC | Ingest asynchronous Razorpay webhook events |
| `GET` | `/api/admin/payments` | Bearer Token | `payments:view` | List payments with filters & counts |
| `GET` | `/api/admin/payments/:id` | Bearer Token | `payments:view` | Full payment detail with audit history |
| `POST` | `/api/admin/payments/:id/refund` | Bearer Token | `payments:refund` | Refund eligible payment (or force by Main Admin) |
| `GET` | `/api/internal/cron/payments-reconcile` | Bearer Cron Secret | — | Reconcile stalled payments & expire stale checkouts |
| `GET` | `/api/internal/cron/refund-eligibility` | Bearer Cron Secret | — | Check SLA breaches & trigger auto-refunds if enabled |

---

### 4. Status Lifecycle & Attempt Statuses

#### Payment Statuses:
- `CREATED`: Razorpay order initialized; no payment made yet.
- `PROCESSING`: Payment authorized or awaiting confirmation from bank.
- `PAID`: Payment captured and verified; consultancy request created.
- `FAILED`: Payment attempt failed. User can retry on same order.
- `EXPIRED`: 30-minute checkout TTL elapsed with no payment.
- `REFUND_PENDING`: Refund initiated with Razorpay; awaiting confirmation.
- `REFUNDED`: Full refund confirmed; consultancy request marked `REFUNDED`.

#### Payment Attempt Statuses:
- `CREATED`: Attempt initialized.
- `AUTHORIZED`: Bank authorized payment; awaiting capture.
- `CAPTURED`: Funds captured successfully.
- `FAILED`: Payment attempt declined by bank/user.
- `REFUNDED`: Attempt refunded.
- `DUPLICATE_REFUNDED`: Extra concurrent/duplicate captured payment automatically refunded.

---

### 5. Payment Stuck in Processing & Double Payment Prevention

- **Order Reuse:** When a user clicks "Book Consultancy", backend checks for an existing active order for that package in `CREATED`/`PROCESSING`/`FAILED` state with `expiresAt > now()`.
  - If previous checkout became `PAID`: returns `200` with `code: "ALREADY_PAID"`.
  - If previous checkout is `PROCESSING`: returns `409` with `code: "PAYMENT_PROCESSING"`.
  - If previous checkout is `CREATED`/`FAILED`: returns the same `razorpayOrderId` so the user retries on the existing order without creating duplicate orders.
- **Duplicate Captured Payments:** If a user pays twice on the same order (e.g. concurrent tabs), the second captured attempt is automatically refunded in full via Razorpay refund API and tagged `DUPLICATE_REFUNDED`.

#### Background Reconciler & Cron Schedule Architecture:
- **Vercel Hobby Plan Constraint:** Vercel Hobby accounts strictly limit cron jobs to **once per day** (with ±59 minutes execution window). Sub-daily expressions (e.g. `*/15 * * * *`) fail deployments with *"Hobby accounts are limited to daily cron jobs"*.
- **Vercel Daily Crons (`vercel.json`):**
  - **Payments Reconcile:** `30 20 * * *` (20:30 UTC ≈ 02:00 IST) — Daily fallback cleanup of stale orders.
  - **Refund Eligibility:** `0 21 * * *` (21:00 UTC ≈ 02:30 IST) — Daily SLA breach check.
- **Frequent 15-Min Reconcile via GitHub Actions (`.github/workflows/payments-reconcile.yml`):**
  - Runs every ~15 minutes (`*/15 * * * *`) free of cost outside Vercel.
  - *Note:* GitHub Actions scheduled triggers may have minor queuing delays, but the cron is strictly a **safety net / backup**: real-time payment confirmation is already handled instantaneously by Razorpay Webhooks, the `/verify` callback API, and frontend status polling.
  - *Pro Plan Note:* If upgrading to Vercel Pro, the 15-minute schedule can be moved directly back into `vercel.json` (`*/15 * * * *`), and the GitHub Actions workflow can be deleted.

#### Reconciler Setup Steps:
1. **Vercel Secret:** Go to **Vercel Dashboard → Project → Settings → Environment Variables** → Add `CRON_SECRET` for Production and Preview.
2. **GitHub Secret:** Go to **GitHub Repository → Settings → Secrets and variables → Actions** → Add repository secret `CRON_SECRET` with the exact same value.
3. **Backend URL Variable (Optional):** In **GitHub Settings → Secrets and variables → Actions → Variables**, optionally add `BACKEND_URL` (e.g. `https://your-custom-domain.com`). If not set, it defaults to `https://backend-vakeelsetu.vercel.app`.
4. **Trigger First Run:** Go to **Actions → Payments Reconcile Cron → Run workflow (workflow_dispatch)** to test connectivity and confirm HTTP 200 response.

---

### 6. Testing Guide

#### A. Postman Workflow:
1. **User Login:** `POST /api/auth/user/login` -> copy `token`.
2. **Checkout:** `POST /api/user/consultancy/checkout`
   ```json
   {
     "callType": "VIDEO_CALL",
     "duration": 15,
     "phoneNumber": "9876543210",
     "email": "user@example.com"
   }
   ```
   Save `checkout.checkoutId` and `checkout.razorpayOrderId`.
3. **Verify Guard on Old Route:** `POST /api/user/consultancy` with same body returns:
   ```json
   {
     "success": false,
     "code": "PAYMENT_REQUIRED",
     "message": "Please complete payment to book a consultancy. Use POST /api/user/consultancy/checkout."
   }
   ```
4. **Admin View:** `GET /api/admin/payments?status=PAID` (with admin token) returns payment list with status counts.
5. **Cron Test:**
   - **With Secret:**
     ```bash
     curl -i -H "Authorization: Bearer <CRON_SECRET>" https://<BACKEND_URL>/api/internal/cron/payments-reconcile
     ```
     Returns `200 OK` with JSON `{ "success": true, "reconciledCount": 0, "expiredCount": 0, "errors": [] }`.
   - **Without Secret:**
     ```bash
     curl -i https://<BACKEND_URL>/api/internal/cron/payments-reconcile
     ```
     Returns `401 Unauthorized` with `{ "success": false, "message": "Unauthorized: Invalid cron secret" }`.

#### B. Browser Test Page (`scripts/razorpay-test-checkout.html`):
1. Open `scripts/razorpay-test-checkout.html` directly in your web browser.
2. Enter backend URL (e.g. `http://localhost:5000`) and paste user JWT token.
3. Click **Proceed to Pay with Razorpay** -> opens official Razorpay Checkout popup in Test Mode.
4. Test Cards:
   - **Success Card:** `4012 0000 0000 0002`, Expiry: `12/28`, CVV: `123`, OTP: `1234`.
   - **Failure Card:** In Razorpay popup, select test card and click "Fail" on mock bank screen.
   - **Success UPI:** `success@razorpay`.
   - **Failure UPI:** `failure@razorpay`.
5. On completion, the test page invokes `/verify` and renders the confirmed payment and consultancy request.

---

### 7. API Error Table

| Case | Status | Code | Message |
|---|---|---|---|
| Payment required on old endpoint | 400 | `PAYMENT_REQUIRED` | Please complete payment to book a consultancy. Use POST /api/user/consultancy/checkout. |
| Previous payment still processing | 409 | `PAYMENT_PROCESSING` | Your previous payment is still being processed by the bank. Please wait — do not pay again. |
| Already paid | 200 | `ALREADY_PAID` | Payment for this package was already completed. |
| Bad HMAC signature | 400 | `INVALID_SIGNATURE` | Payment signature verification failed. |
| Not the owner / Not found | 404 | — | Payment order not found. |
| Refund before deadline (staff) | 400 | — | Payment is not yet eligible for refund (7 working days SLA has not passed). |
| Refund already done / pending | 409 | — | Payment has already been refunded or has a refund pending. |
| Payments not configured | 503 | — | Payments are not configured. |
| Insufficient permission | 403 | — | Access forbidden. Insufficient permissions. |
| Cron without secret | 401 | — | Unauthorized: Invalid cron secret |

---

### 8. Production Go-Live Checklist

- [ ] Razorpay KYC verification complete on business dashboard.
- [ ] Swap environment variables from test keys (`rzp_test_...`) to live keys (`rzp_live_...`).
- [ ] Configure live webhook endpoint in Razorpay Dashboard (`https://<backend-domain>/api/payments/razorpay/webhook`) with newly generated live secret.
- [ ] Ensure `PAYMENTS_ENABLED=true` in production environment.
- [ ] Run migration and seed on production database before deploying new frontend code.
- [ ] Deploy backend and frontend simultaneously.

---

## 30. My Bookings (User) — Postman Guide

### 1. Overview
The **"My Bookings"** feature provides a unified, client-facing portal where a logged-in **user (client)** can view and inspect every legal consultancy session they have booked, ordered newest first.

- **What Appears in My Bookings:**
  - All finalized legal consultancy bookings (`ConsultancyRequest`) created by the user, including upcoming/confirmed appointments, past completed consultations, and refunded consultations.
  - Active checkout sessions where payment is currently being processed by the bank/gateway (`PAYMENT_PROCESSING`), even before the underlying consultancy record is finalized. This gives users immediate visibility and prevents unintentional duplicate payments.
- **Difference from "My Payments" (`GET /api/user/payments`):**
  - **My Payments** is an accounting/transactional ledger showing all checkout attempts, raw paise values, gateway attempt logs, and failed/expired checkout sessions.
  - **My Bookings** is a service-oriented schedule focused on the consultation experience: formatted titles (e.g. `Video Call Consultation • 30 min`), clear user-friendly status labels, contact snapshots, action flags (`canViewReceipt`, `refundEligibleNow`), and a chronological lifecycle timeline.

---

### 2. Endpoints & Query Parameters

All endpoints require authentication (`auth_token` cookie or `Authorization: Bearer <user_token>`) and the `USER` role.

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/user/bookings` | List authenticated user's bookings with pagination, date filtering, and global status tab counts |
| `GET` | `/api/user/bookings/:id` | Retrieve single booking detail with chronological event timeline (lookup by consultancy ID or processing payment ID) |

#### Query Parameters for `GET /api/user/bookings`

| Parameter | Type | Default | Description |
|---|---|---|---|
| `status` | string | `ALL` | Filter by status group: `UPCOMING`, `PROCESSING`, `COMPLETED`, `REFUNDED`, or `ALL` |
| `from` | ISO Date / `YYYY-MM-DD` | optional | Lower bound filter on booking creation date (`createdAt >= from`) |
| `to` | ISO Date / `YYYY-MM-DD` | optional | Upper bound filter on booking creation date (`createdAt <= to`) |
| `page` | integer | `1` | Page number (must be $\ge 1$) |
| `limit` | integer | `10` | Page size (min: `1`, max: `50`) |

*Note: The returned `counts` object ignores the `status` filter so status navigation tabs in UI clients always display accurate counts across all categories.*

---

### 3. The Booking Object Specification

Each item in `bookings` follows this standardized schema:

| Field | Type | Description |
|---|---|---|
| `id` | string (UUID) | Unique internal identifier (Consultancy Request ID, or Payment ID for processing items) |
| `bookingId` | string \| null | Human-readable booking reference formatted as `VSB-<YYYY><MonthLetter><6 random chars>`, e.g. `"VSB-2026J5TW7HN"`. Is `null` for `PAYMENT_PROCESSING` items |
| `title` | string | Human-readable package title, e.g. `"Video Call Consultation • 30 min"` |
| `callStatus` | string | Call status flag: `"PENDING"` (call scheduled / awaiting completion) or `"COMPLETED"` (call finished) |
| `status` | string | Granular lifecycle status (`CONFIRMED`, `REQUESTED`, `PAYMENT_PROCESSING`, `COMPLETED`, `REFUND_IN_PROGRESS`, `REFUNDED`) |
| `statusGroup` | string | High-level status tab: `UPCOMING`, `PROCESSING`, `COMPLETED`, `REFUNDED` |
| `statusLabel` | string | User-friendly explanatory message displayed in client UI |
| `callType` | string | `CALL` or `VIDEO_CALL` |
| `durationMinutes` | number | Consultation duration in minutes (`15` or `30`) |
| `price` | number | Package price in INR rupees |
| `currency` | string | Always `"INR"` |
| `contact` | object | Snapshot `{ phoneNumber, email }` submitted for the consultation |
| `payment` | object \| null | Payment details (`null` for legacy free bookings): `{ status, amount, paidAt, razorpayOrderId, razorpayPaymentId, refundEligibleAt, refundedAt }` |
| `completedAt` | string \| null | ISO timestamp when marked completed by administration |
| `createdAt` | string | ISO timestamp of booking creation |
| `updatedAt` | string | ISO timestamp of last update |
| `actions` | object | Permitted client actions: `{ canViewReceipt: boolean, refundEligibleNow: boolean }` |

---

### 3.1 Configurable Booking ID Format
Booking IDs can be customized via environment variables without requiring code changes:

- **Environment Variable:** `BOOKING_ID_FORMAT` (Default: `"VSB-{YYYY}{MONTH_LETTER}{RAND6}"`)
- **Timezone:** `ID_TIMEZONE` (Default: `"Asia/Kolkata"`)
- **Charset:** `ID_RANDOM_CHARSET` (Default: `"ABCDEFGHJKLMNPQRSTUVWXYZ23456789"`, unambiguous 32-character set without `0/O/1/I`)

#### Supported Tokens
| Token | Description | Example (Oct 23, 2026 IST) |
|---|---|---|
| `{YYYY}` | 4-digit year in `ID_TIMEZONE` | `2026` |
| `{YY}` | 2-digit year in `ID_TIMEZONE` | `26` |
| `{MM}` | 2-digit month (01–12) in `ID_TIMEZONE` | `10` |
| `{DD}` | 2-digit day (01–31) in `ID_TIMEZONE` | `23` |
| `{MONTH_LETTER}` | Single-letter month code (A=Jan … L=Dec) in `ID_TIMEZONE` | `J` (for October) |
| `{RANDn}` | `n` cryptographically random chars from charset ($4 \le n \le 12$) | `{RAND6}` $\rightarrow$ `5TW7HN` |

#### Format Examples
1. **Default Format:** `"VSB-{YYYY}{MONTH_LETTER}{RAND6}"` $\rightarrow$ `VSB-2026J5TW7HN`
2. **Dated Year-Month:** `"VKLS-BKC-{YYYY}-{RAND6}"` $\rightarrow$ `VKLS-BKC-2026-8F4K29`
3. **Compact Date:** `"BK-{YY}{MM}{DD}-{RAND5}"` $\rightarrow$ `BK-261023-M8N9K`

#### Validation Rules & Safe Fallback
- **Allowed Tokens:** Only `{YYYY}`, `{YY}`, `{MM}`, `{DD}`, `{MONTH_LETTER}`, and `{RANDn}` ($4 \le n \le 12$).
- **Mandatory Random Token:** Must contain at least one `{RANDn}` token with $n \ge 4$.
- **Allowed Literals:** Literal text between tokens can only contain uppercase `A–Z`, `0–9`, and `-`.
- **Max Length:** Maximum expanded string length must be $\le 40$ characters.
- **Fail-Safe Startup:** If an invalid template is provided in `.env`, the server logs a clear warning and automatically falls back to `"VSB-{YYYY}{MONTH_LETTER}{RAND6}"` without crashing.
- **Backward Compatibility:** Changing the format affects **only new IDs**; old IDs remain valid and searchable via exact string matching.
- **Vercel / Cloud Deployment:** On Vercel, update Environment Variables in the project settings and redeploy.

---

### 4. Status Mapping Table

| Source State | `status` | `statusGroup` | `statusLabel` |
|---|---|---|---|
| Payment `PROCESSING` (or `CREATED` with $\ge 1$ attempt, no consultancy) | `PAYMENT_PROCESSING` | `PROCESSING` | Payment processing – don't pay again |
| Consultancy `PENDING` + Payment `PAID` | `CONFIRMED` | `UPCOMING` | Confirmed – our team will call you |
| Consultancy `PENDING` (Legacy, no payment) | `REQUESTED` | `UPCOMING` | Request received |
| Payment `REFUND_PENDING` (Consultancy not completed) | `REFUND_IN_PROGRESS` | `REFUNDED` | Refund in progress |
| Consultancy `REFUNDED` or Payment `REFUNDED` | `REFUNDED` | `REFUNDED` | Refunded |
| Consultancy `COMPLETED` | `COMPLETED` | `COMPLETED` | Completed |

---

### 5. Request & Response Samples

#### A. List All Bookings (`GET /api/user/bookings`)
**Response (200 OK):**
```json
{
  "success": true,
  "bookings": [
    {
      "id": "c7a8b9c0-1111-2222-3333-444455556666",
      "bookingId": "VSB-2026J5TW7HN",
      "title": "Video Call Consultation • 30 min",
      "callStatus": "PENDING",
      "status": "CONFIRMED",
      "statusGroup": "UPCOMING",
      "statusLabel": "Confirmed – our team will call you",
      "callType": "VIDEO_CALL",
      "durationMinutes": 30,
      "price": 899,
      "currency": "INR",
      "contact": {
        "phoneNumber": "9876543210",
        "email": "user@example.com"
      },
      "payment": {
        "status": "PAID",
        "amount": 899,
        "paidAt": "2026-10-22T08:10:00.000Z",
        "razorpayOrderId": "order_XXXX12345",
        "razorpayPaymentId": "pay_XXXX12345",
        "refundEligibleAt": "2026-10-31T18:29:59.000Z",
        "refundedAt": null
      },
      "completedAt": null,
      "createdAt": "2026-10-22T08:10:05.000Z",
      "updatedAt": "2026-10-22T08:10:05.000Z",
      "actions": {
        "canViewReceipt": true,
        "refundEligibleNow": false
      }
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 10,
    "total": 1,
    "totalPages": 1,
    "hasNextPage": false
  },
  "counts": {
    "ALL": 1,
    "UPCOMING": 1,
    "PROCESSING": 0,
    "COMPLETED": 0,
    "REFUNDED": 0
  }
}
```

#### B. Filter by Status Group (`GET /api/user/bookings?status=UPCOMING`)
Filters `bookings` to only items with `statusGroup === 'UPCOMING'`. Tab counts in `counts` remain global across all groups.

#### C. `PAYMENT_PROCESSING` Item Example
```json
{
  "id": "8c5b341c-17b8-4e82-87e2-c5d9cb632c9e",
  "bookingId": null,
  "title": "Call Consultation • 15 min",
  "callStatus": "PENDING",
  "status": "PAYMENT_PROCESSING",
  "statusGroup": "PROCESSING",
  "statusLabel": "Payment processing – don't pay again",
  "callType": "CALL",
  "durationMinutes": 15,
  "price": 199,
  "currency": "INR",
  "contact": {
    "phoneNumber": "9876543210",
    "email": "user@example.com"
  },
  "payment": {
    "status": "PROCESSING",
    "amount": 199,
    "paidAt": null,
    "razorpayOrderId": "order_PROC98765",
    "razorpayPaymentId": "pay_ATTEMPT001",
    "refundEligibleAt": null,
    "refundedAt": null
  },
  "completedAt": null,
  "createdAt": "2026-10-22T09:00:00.000Z",
  "updatedAt": "2026-10-22T09:01:00.000Z",
  "actions": {
    "canViewReceipt": false,
    "refundEligibleNow": false
  }
}
```

#### D. Detail View with Timeline (`GET /api/user/bookings/:id`)
**Response (200 OK):**
```json
{
  "success": true,
  "booking": {
    "id": "c7a8b9c0-1111-2222-3333-444455556666",
    "bookingId": "VSB-2026J5TW7HN",
    "title": "Video Call Consultation • 30 min",
    "callStatus": "PENDING",
    "status": "CONFIRMED",
    "statusGroup": "UPCOMING",
    "statusLabel": "Confirmed – our team will call you",
    "callType": "VIDEO_CALL",
    "durationMinutes": 30,
    "price": 899,
    "currency": "INR",
    "contact": {
      "phoneNumber": "9876543210",
      "email": "user@example.com"
    },
    "payment": {
      "status": "PAID",
      "amount": 899,
      "paidAt": "2026-10-22T08:10:00.000Z",
      "razorpayOrderId": "order_XXXX12345",
      "razorpayPaymentId": "pay_XXXX12345",
      "refundEligibleAt": "2026-10-31T18:29:59.000Z",
      "refundedAt": null
    },
    "completedAt": null,
    "createdAt": "2026-10-22T08:10:05.000Z",
    "updatedAt": "2026-10-22T08:10:05.000Z",
    "actions": {
      "canViewReceipt": true,
      "refundEligibleNow": false
    },
    "timeline": [
      {
        "at": "2026-10-22T08:10:00.000Z",
        "event": "PAYMENT_PAID"
      },
      {
        "at": "2026-10-22T08:10:05.000Z",
        "event": "BOOKING_CONFIRMED"
      }
    ]
  }
}
```

---

### 6. Error Reference Table

| Case | Status | Message | Description |
|---|---|---|---|
| No token | `401 Unauthorized` | `Authentication required. Please login.` | Missing or expired authentication token. |
| Advocate / staff token | `403 Forbidden` | `Access forbidden. Insufficient permissions.` | Caller does not possess the `USER` role. |
| Invalid query parameter | `400 Bad Request` | Zod validation error message (e.g. `Limit cannot exceed 50.`) | Parameter fails Zod validation schema. |
| Booking not found / not owned | `404 Not Found` | `Booking not found.` | Booking does not exist or belongs to another user (uniform 404 prevents ID sniffing). |

---

### 7. Step-by-Step Postman Verification Flow

1. **User Login:**
   - Execute `POST /api/auth/user/login` (or verify OTP).
   - Save the returned JWT token to Postman environment variable `{{user_token}}`.
2. **Book and Pay a Consultancy:**
   - Follow the Checkout & Payment flow in **Section 29** (`POST /api/user/consultancy/checkout` and `/verify`).
3. **List All Bookings:**
   - `GET /api/user/bookings` with `Authorization: Bearer {{user_token}}`.
   - Verify `success: true`, inspect `counts` summary and `bookings` array.
   - Save the first booking `id` into `{{booking_id}}`.
4. **Filter by Upcoming Status:**
   - `GET /api/user/bookings?status=UPCOMING`.
   - Verify all returned items have `statusGroup === 'UPCOMING'`.
5. **Filter by Completed Status:**
   - `GET /api/user/bookings?status=COMPLETED`.
   - After administration marks the booking completed (`PATCH /api/admin/consultancy/:id/status`), verify it appears under `COMPLETED`.
6. **Verify Pagination:**
   - `GET /api/user/bookings?page=1&limit=1`.
   - Verify `pagination: { page: 1, limit: 1, total, totalPages, hasNextPage }`.
   - Advance to `?page=2&limit=1` to inspect next item without duplicate entries.
7. **Get Booking Detail & Timeline:**
   - `GET /api/user/bookings/{{booking_id}}`.
   - Verify `booking` contains full details plus chronological `timeline` array containing lifecycle events.
8. **Security Check (Cross-User ID Isolation):**
   - Attempt `GET /api/user/bookings/{{other_user_booking_id}}`.
   - Verify `404 Not Found` with `{ "success": false, "message": "Booking not found." }`.
9. **Role Permission Check:**
   - Pass an advocate token to `GET /api/user/bookings`.
   - Verify `403 Forbidden` with `{ "success": false, "message": "Access forbidden. Insufficient permissions." }`.

---

### 8. Backfill Legacy Booking IDs

To generate and assign formatted `bookingId` values to existing legacy consultancy records that were created prior to this feature:

```bash
# Dry Run (Inspect proposed IDs without making changes to the database):
node scripts/backfill-booking-ids.js

# Apply Updates (Writes generated booking IDs to database):
node scripts/backfill-booking-ids.js --apply
```

- Each assigned `bookingId` is derived from the record's own `createdAt` timestamp in **`Asia/Kolkata` (IST)** timezone (maintaining chronological year/month letter consistency).
- Collision avoidance is built in with in-memory validation and retry logic.

---

### 9. Production Deployment Order (Booking ID Migration)

When releasing this feature to the production environment, execute the steps in this strict order:

1. **Run Database Migration:**
   ```bash
   npx prisma migrate deploy
   ```
   *(Applies the pending additive migration `add_consultancy_booking_id` to add `bookingId String? @unique` without data loss or downtime).*

2. **Deploy Application Code:**
   Deploy the updated backend code to production servers / serverless platforms.

3. **Backfill Existing Records:**
   ```bash
   node scripts/backfill-booking-ids.js --apply
   ```
   *(Populates `bookingId` for all historical consultancy records based on their original `createdAt` in IST).*

---

## 31. Database Migrations Policy & Workflow

> [!CAUTION]
> **Important Migration Rules:**
> - **`prisma migrate dev` does NOT work in this repository** because historical migrations cannot be replayed cleanly on a shadow database (`Error: P3006` on `20260925160000_add_ipc_bns_section_order`).
> - **NEVER use `prisma migrate reset` or `prisma db push`** in any environment.

### Creating New Migrations
New migrations must be generated by computing the precise SQL diff directly against `schema.prisma` without shadow DB dependency:
```bash
# 1. Generate SQL diff script into a timestamped migration folder
mkdir -p prisma/migrations/<YYYYMMDDHHMMSS>_<migration_name>
npx prisma migrate diff \
  --from-schema-datasource prisma/schema.prisma \
  --to-schema-datamodel prisma/schema.prisma \
  --script > prisma/migrations/<YYYYMMDDHHMMSS>_<migration_name>/migration.sql

# 2. Review the generated SQL thoroughly (ensure no unexpected DROP / ALTER statements)

# 3. Apply the migration cleanly
npx prisma migrate deploy

# 4. Confirm database status
npx prisma migrate status
```

### Resolving Failed Migrations (e.g. Production / New Environments)
On any database environment where past migration `20261007145000_add_rbac_system` shows as failed in `_prisma_migrations`:
1. First verify with `npx prisma migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --script` to confirm all objects already exist.
2. Mark the migration as applied before running `migrate deploy`:
   ```bash
   npx prisma migrate resolve --applied 20261007145000_add_rbac_system
   ```
3. Then execute `npx prisma migrate deploy`.

---

## 32. Advocate Booking (Lawyer Booking) — Complete Postman & Integration Guide

### 1. Overview & Architecture

The Advocate Booking system enables users to discover bookable advocates, view real-time availability across appointment modes, lock a time slot with a transactional 10-minute hold, pay upfront via Razorpay, and have the advocate contact them directly at the scheduled time.

```mermaid
sequenceDiagram
    autonumber
    actor User as User / Client
    participant API as VakeelSetu API
    participant DB as Neon PostgreSQL
    participant RZP as Razorpay Gateway
    actor Adv as Advocate

    User->>API: GET /api/advocates/:id/booking-options
    API-->>User: Bookable modes, durations & rates (subject removed; may be added back later)
    User->>API: GET /api/advocates/:id/busy-slots?from=...&to=...
    API-->>User: Busy intervals (CONFIRMED + active HOLDs)
    User->>API: POST /api/user/advocate-bookings/checkout (slot, mode)
    Note over API,DB: Locks advocate row (FOR UPDATE)<br/>Validates slot & user overlap<br/>Creates HOLD booking + Razorpay order
    API-->>User: razorpayOrderId, amount (paise), holdExpiresAt
    User->>RZP: Completes payment
    User->>API: POST /api/payments/verify (orderId, paymentId, signature)
    Note over API,DB: Verifies HMAC signature<br/>Locks advocate row (FOR UPDATE)<br/>Confirms booking (status: CONFIRMED)
    API-->>User: Booking confirmed (VLB-YYYYMXXXXXX)
    Note over Adv,API: Advocate views appointment
    Adv->>API: GET /api/advocate/appointments?filter=UPCOMING
    API-->>Adv: Appointments list (with user contact info & net advocate fee)
    Note over Adv,User: Advocate calls user at startAt
    Adv->>API: PATCH /api/advocate/appointments/:id/complete
    API-->>Adv: Appointment marked COMPLETED
```

---

### 2. Pricing & Currency Specifications

All financial amounts in database and API payloads are strictly stored and computed in **paise integers** (`100 paise = ₹1.00`).

| Mode | Base Duration | Extendable? | Step Size | Rate Field on Advocate | Calculation Formula |
|---|---|---|---|---|---|
| `VOICE_CALL` | **15 minutes** (default) | **Yes (+15 min steps)** | 15 min | `voiceCallPricePer15Min` (₹ / 15 min) | `fee = voiceCallPricePer15Min * (durationMinutes / 15)` |
| `VIDEO_CALL` | **15 minutes** (default) | **Yes (+15 min steps)** | 15 min | `videoCallPricePer15Min` (₹ / 15 min) | `fee = videoCallPricePer15Min * (durationMinutes / 15)` |
| `IN_PERSON` | `advocate.officeVisitDurationMinutes` (>= 15 min) | **No (Fixed)** | Fixed | `offlineVisitingFee` (₹ flat) | `fee = offlineVisitingFee` (fixed flat fee) |

> **Historical Snapshot Preservation:**
> Existing bookings in `AdvocateBooking` permanently retain their historical `durationMinutes`, `startAt`, `endAt`, `feePaise`, `gstPaise`, `platformFeePaise`, and `totalPaise`. They are immutable and never re-evaluated against subsequent advocate rate changes.

#### Duration Extension Rules:
- **Voice and Video Calls are Extendable:** The user selects a start slot (default **15 min**) and can extend or reduce it in **+15 min / −15 min steps** (15, 30, 45, 60, ...).
- **One Booking Locks Full Range:** A single booking from `startAt` to `startAt + durationMinutes` locks that entire time range. Both the advocate's availability and the user's schedule are blocked for the full duration.
- **Price Calculation:** `fee = pricePer15Min * (durationMinutes / 15)`. **No discounts.** GST (18%) applies to the total consultation fee. Platform fee (flat ₹25) applies **once per booking**, not per 15-minute step.
- **No Business Maximum Duration:** Any duration is permitted subject to technical sanity checks:
  1. Multiple of 15 min ($\ge 15$).
  2. The booking must **end on the same IST day** it starts (end time $\le$ 24:00 IST that day).
  3. Total amount $\le$ Razorpay maximum per-payment limit (`RAZORPAY_MAX_PAYMENT_AMOUNT_RUPEES`, default ₹5,00,000).
- **In-Person is Fixed:** `IN_PERSON` visits are NOT extendable. Their duration is strictly the advocate's configured `officeVisitDurationMinutes`.
- **Backward Compatible:** If `durationMinutes` is omitted from quote or checkout, it defaults to 15 (Voice/Video) or the advocate's fixed duration (In-Person).

#### Breakdown & Taxes:
- **Advocate Fee (`feePaise`):** `Math.round(fee * 100)`. Stored directly in paise. Minimum is ₹1 (100 paise).
- **GST (`gstPaise`):** `Math.round(feePaise * (BOOKING_GST_PERCENT / 100))` (Default `18%`). Tax applies **only to the advocate fee**.
- **Platform Fee (`platformFeePaise`):** `Math.round(BOOKING_PLATFORM_FEE * 100)` (Default `₹25` = `2500 paise`). **No GST** is charged on the platform fee.
- **Total Amount (`totalAmountPaise`):** `feePaise + gstPaise + platformFeePaise`.

#### Example 1 (Voice Call @ ₹510 per 15 min extended to 30 min):
- Multiplier: `30 / 15 = 2`
- Advocate Fee: `510 * 2 = ₹1,020.00` (`102000 paise`)
- GST (18%): `round(102000 * 0.18) = 18360 paise` (`₹183.60`)
- Platform Fee: `2500 paise` (`₹25.00` flat once)
- Total: `102000 + 18360 + 2500 = 122860 paise` (`₹1,228.60`)

#### Example 2 (In-Person Consultation: 60 min @ ₹1,500):
- Advocate Fee: `1500 * 100 = 150000 paise` (`₹1,500.00`)
- Duration: `60 minutes` (from `advocate.officeVisitDurationMinutes`, not extendable)
- GST (18%): `round(150000 * 0.18) = 27000 paise` (`₹270.00`)
- Platform fee: `2500 paise` (`₹25.00`)
- Total: `150000 + 27000 + 2500 = 179500 paise` (`₹1,795.00`)

#### Environment Variables Reference:
| Variable | Default | Purpose |
|---|---|---|
| `BOOKING_HOLD_DURATION_MINUTES` | `10` | Duration of active slot hold before checkout expires |
| `BOOKING_GST_PERCENT` | `18` | GST percentage applied strictly to lawyer fee |
| `BOOKING_PLATFORM_FEE` | `25` | Platform convenience fee in Rupees (flat) |
| `BOOKING_MIN_LEAD_TIME_MINUTES` | `15` | Minimum minutes in future required for booking `startAt` |
| `BOOKING_MAX_FUTURE_DAYS` | `30` | Maximum days in future allowed for booking `startAt` |
| `BOOKING_TIMEZONE` | `Asia/Kolkata` | Working timezone (IST) for calendar day & month generation |
| `ADVOCATE_BOOKING_ID_FORMAT` | `VLB-{YYYY}{MONTH_LETTER}{RAND6}` | Format for human-readable booking IDs (e.g. `VLB-2026J4X8K9P`) |

---

### 3. Slot Rules & Concurrency Control

1. **Frontend-Driven Calendar:**
   The frontend generates calendar slot grids based on the advocate's duration (15 min for voice/video, `officeVisitDurationMinutes` for in-person) and filters them against `GET /api/advocates/:id/busy-slots`.
2. **Grid Alignment Validation:**
   - **All Modes (`VOICE_CALL`, `VIDEO_CALL`, `IN_PERSON`):** `startAt.getMinutes() % 15 === 0` and `startAt.getSeconds() === 0`.
   - All appointments start on 15-minute grid boundaries (`:00`, `:15`, `:30`, `:45`).
   - Slot end time: `endAt = new Date(startAt.getTime() + durationMinutes * 60000)`.
3. **Cross-Mode Overlap Protection:**
   An advocate has only **one physical schedule**. If an advocate has a 45-minute In-Person booking from `14:00` to `14:45`, all voice/video slots within that entire 45-minute window (`14:00`, `14:15`, `14:30`) are occupied.
4. **User Conflict Protection:**
   A user cannot book two overlapping appointments with different advocates. Attempting to book during an existing confirmed or active hold slot returns `409 Conflict` (`code: USER_SLOT_CONFLICT`).
5. **Concurrency & Race Conditions:**
   All slot modifications (hold creation, checkout reuse, and payment confirmation) execute inside transactions with PostgreSQL row-level locks (`SELECT id FROM "Advocate" WHERE id = $1 FOR UPDATE`). Two users clicking "Pay" on the exact same slot concurrently are serialized: the second request is rejected with `409 Conflict` (`code: SLOT_TAKEN`).

---

### 4. Status State Machines & Visibility

#### Advocate Booking Status (`AdvocateBookingStatus`):
```
[HOLD] ──(payment verified)──> [CONFIRMED] ──(lawyer completes)──> [COMPLETED]
   │                               │
   ├──(10 min timeout)──> [EXPIRED]├──(admin/webhook refund)──> [REFUNDED]
   └──(payment failed)──> [FAILED] └──(late pay conflict)──> [CANCELLED] (auto-refunded)
```

#### Status Mappings Across Endpoints:

| Internal DB Status | User `GET /api/user/bookings` | Advocate `GET /api/advocate/appointments` |
|---|---|---|
| `HOLD` | Not visible in list (or ignored if uncommitted) | Not visible |
| `CONFIRMED` (`now < startAt`) | `statusGroup: UPCOMING`, `statusLabel: Confirmed – advocate will call you` | Filter `UPCOMING` |
| `CONFIRMED` (`now >= startAt`) | `statusGroup: UPCOMING`, `statusLabel: Scheduled time passed – awaiting completion` | Filter `PAST_DUE` |
| `COMPLETED` | `statusGroup: COMPLETED`, `statusLabel: Completed` | Filter `COMPLETED` |
| `REFUNDED` | `statusGroup: CANCELLED`, `statusLabel: Refunded` | Filter `REFUNDED` |
| `CANCELLED` | `statusGroup: CANCELLED`, `statusLabel: Cancelled & Refunded` | Filter `REFUNDED` |
| `EXPIRED` | `statusGroup: EXPIRED`, `statusLabel: Hold expired` | Not visible |

---

### 5. API Reference Table

| Method | Endpoint | Auth | Permission | Purpose |
|---|---|---|---|---|
| `GET` | `/api/advocates/:id/booking-options` | None | Public | Get bookable modes, prices & durations (subject removed; may be added back later) |
| `GET` | `/api/advocates/:id/busy-slots` | None | Public | Get busy intervals for a date range |
| `POST` | `/api/advocates/:id/booking-quote` | None | Public | Calculate exact fee, GST & total before checkout |
| `POST` | `/api/user/advocate-bookings/checkout` | User JWT | None | Lock slot (10m hold) & create Razorpay order |
| `POST` | `/api/payments/verify` | User JWT | None | Verify Razorpay payment signature & confirm slot |
| `GET` | `/api/user/bookings` | User JWT | None | Unified My Bookings (`?type=ALL\|CONSULTANCY\|ADVOCATE`) |
| `GET` | `/api/user/bookings/:id` | User JWT | None | Detailed booking view with event timeline |
| `GET` | `/api/advocate/appointments` | Advocate JWT | None | Advocate's appointments (`?filter=UPCOMING\|PAST_DUE\|COMPLETED\|REFUNDED`) |
| `GET` | `/api/advocate/appointments/:id` | Advocate JWT | None | Advocate appointment detail with client contact & net fee |
| `PATCH` | `/api/advocate/appointments/:id/complete` | Advocate JWT | None | Mark appointment complete (allowed when `now >= startAt`) |
| `GET` | `/api/admin/advocate-bookings` | Admin JWT | `advocate_bookings:view` | Admin list with search, status, mode & date filters |
| `GET` | `/api/admin/advocate-bookings/:id` | Admin JWT | `advocate_bookings:view` | Admin booking detail with payment attempts & timeline |
| `POST` | `/api/payments/admin/refund` | Admin JWT | `payments:refund` | Refund advocate booking payment via Razorpay |

---

### 6. Endpoint Request & Response Examples

#### A. Get Booking Options (`GET /api/advocates/:id/booking-options`)
- **URL:** `/api/advocates/442f6fa6-d27a-40a7-9d85-7c03dc69c1f8/booking-options`
- **Response (200 OK):**
```json
{
  "success": true,
  "advocate": {
    "id": "442f6fa6-d27a-40a7-9d85-7c03dc69c1f8",
    "fullName": "Adv. Priya Patel",
    "profilePhotoUrl": null,
    "bestPracticeArea": "Property & Real Estate"
  },
  "bookable": true,
  "modes": [
    {
      "mode": "VOICE_CALL",
      "label": "Voice Call",
      "priceLabel": "₹510 / 15 min",
      "durationMinutes": 15,
      "extendable": true,
      "stepMinutes": 15,
      "minDurationMinutes": 15,
      "pricePerStep": 510,
      "fee": 510,
      "feePaise": 51000,
      "gst": 91.8,
      "gstPercent": 18,
      "gstPaise": 9180,
      "platformFee": 25,
      "platformFeePaise": 2500,
      "total": 626.8,
      "totalPaise": 62680
    },
    {
      "mode": "VIDEO_CALL",
      "label": "Video Call",
      "priceLabel": "₹750 / 15 min",
      "durationMinutes": 15,
      "extendable": true,
      "stepMinutes": 15,
      "minDurationMinutes": 15,
      "pricePerStep": 750,
      "fee": 750,
      "feePaise": 75000,
      "gst": 135,
      "gstPercent": 18,
      "gstPaise": 13500,
      "platformFee": 25,
      "platformFeePaise": 2500,
      "total": 910,
      "totalPaise": 91000
    },
    {
      "mode": "IN_PERSON",
      "label": "In-Person Meeting",
      "priceLabel": "₹2,000 / 60 min",
      "durationMinutes": 60,
      "extendable": false,
      "stepMinutes": null,
      "minDurationMinutes": 60,
      "pricePerStep": null,
      "fee": 2000,
      "feePaise": 200000,
      "gst": 360,
      "gstPercent": 18,
      "gstPaise": 36000,
      "platformFee": 25,
      "platformFeePaise": 2500,
      "total": 2385,
      "totalPaise": 238500
    }
  ],
  "voiceCallPricePer15Min": 510,
  "videoCallPricePer15Min": 750,
  "offlineVisitingFee": 2000,
  "officeVisitDurationMinutes": 60,
  "slotMinutes": 15,
  "inPersonMinutes": 60,
  "minLeadMinutes": 30,
  "maxDaysAhead": 30,
  "timezone": "Asia/Kolkata"
}
```

---

#### B. Get Busy Slots (`GET /api/advocates/:id/busy-slots`)
- **URL:** `/api/advocates/442f6fa6-d27a-40a7-9d85-7c03dc69c1f8/busy-slots?date=2026-10-25`
- **Response (200 OK):**
```json
{
  "success": true,
  "date": "2026-10-25",
  "timezone": "Asia/Kolkata",
  "busy": [
    {
      "startAt": "2026-10-25T04:30:00.000Z",
      "endAt": "2026-10-25T05:00:00.000Z"
    }
  ]
}
```

---

#### C. Get Quote (`POST /api/advocates/:id/booking-quote`)
- **URL:** `/api/advocates/442f6fa6-d27a-40a7-9d85-7c03dc69c1f8/booking-quote`
- **Request Body (30 min extension):**
```json
{
  "mode": "VOICE_CALL",
  "startAt": "2026-10-25T06:00:00.000Z",
  "durationMinutes": 30
}
```
- **Response (200 OK):**
```json
{
  "success": true,
  "available": true,
  "startAt": "2026-10-25T06:00:00.000Z",
  "endAt": "2026-10-25T06:30:00.000Z",
  "durationMinutes": 30,
  "mode": "VOICE_CALL",
  "breakdown": {
    "mode": "VOICE_CALL",
    "label": "Voice Call",
    "priceLabel": "₹510 / 15 min",
    "durationMinutes": 30,
    "extendable": true,
    "stepMinutes": 15,
    "minDurationMinutes": 15,
    "pricePerStep": 510,
    "fee": 1020,
    "feePaise": 102000,
    "gst": 183.6,
    "gstPercent": 18,
    "gstPaise": 18360,
    "platformFee": 25,
    "platformFeePaise": 2500,
    "total": 1228.6,
    "totalPaise": 122860,
    "endAt": "2026-10-25T06:30:00.000Z"
  }
}
```

---

#### D. Create Checkout (`POST /api/user/advocate-bookings/checkout`)
- **Headers:** `Authorization: Bearer {{user_token}}`
- **Request Body (30 min extension):**
```json
{
  "advocateId": "442f6fa6-d27a-40a7-9d85-7c03dc69c1f8",
  "mode": "VOICE_CALL",
  "startAt": "2026-10-25T06:00:00.000Z",
  "durationMinutes": 30
}
```
- **Response (201 Created):**
```json
{
  "success": true,
  "checkout": {
    "checkoutId": "payment-uuid",
    "razorpayOrderId": "order_XXXXX12345",
    "amount": 122860,
    "currency": "INR",
    "keyId": "rzp_test_XXXX",
    "status": "CREATED",
    "expiresAt": "2026-10-24T10:00:00.000Z",
    "booking": {
      "id": "ef47a0f6-57ac-4e1b-a51f-e7c4c510f814",
      "mode": "VOICE_CALL",
      "startAt": "2026-10-25T06:00:00.000Z",
      "endAt": "2026-10-25T06:30:00.000Z",
      "durationMinutes": 30,
      "subject": null,
      "breakdown": {
        "mode": "VOICE_CALL",
        "label": "Voice Call",
        "priceLabel": "₹510 / 15 min",
        "durationMinutes": 30,
        "extendable": true,
        "stepMinutes": 15,
        "minDurationMinutes": 15,
        "pricePerStep": 510,
        "fee": 1020,
        "feePaise": 102000,
        "gst": 183.6,
        "gstPercent": 18,
        "gstPaise": 18360,
        "platformFee": 25,
        "platformFeePaise": 2500,
        "total": 1228.6,
        "totalPaise": 122860,
        "endAt": "2026-10-25T06:30:00.000Z"
      }
    },
    "prefill": {
      "name": "Rahul Verma",
      "email": "rahul.verma@example.com",
      "contact": "9876543210"
    }
  }
}
```

---

#### E. Verify Payment (`POST /api/payments/verify`)
- **Headers:** `Authorization: Bearer {{user_token}}`
- **Request Body:**
```json
{
  "razorpay_order_id": "order_XXXXX12345",
  "razorpay_payment_id": "pay_YYYYY67890",
  "razorpay_signature": "generated_hmac_sha256_hex"
}
```
- **Response (200 OK):**
```json
{
  "success": true,
  "message": "Payment verified and booking confirmed successfully.",
  "payment": {
    "id": "payment-uuid",
    "status": "PAID",
    "purpose": "ADVOCATE_BOOKING",
    "amount": 626.8,
    "paidAt": "2026-10-24T09:55:00.000Z"
  },
  "booking": {
    "id": "ef47a0f6-57ac-4e1b-a51f-e7c4c510f814",
    "bookingId": "VLB-2026J4X8K9P",
    "status": "CONFIRMED",
    "mode": "VOICE_CALL",
    "startAt": "2026-10-25T06:00:00.000Z",
    "endAt": "2026-10-25T06:15:00.000Z",
    "subject": "Property & Real Estate Dispute"
  }
}
```

---

#### F. Cancel Checkout & Release Slot HOLD (`POST /api/user/advocate-bookings/checkout/:checkoutId/cancel`)
- **Headers:** `Authorization: Bearer {{user_token}}`
- **Path Parameter:** `checkoutId` (UUID returned during checkout creation)
- **Rate Limit:** Standard authenticated general rate limit
- **Behavior:** Safely checks Razorpay order payments before releasing the hold. Ensures that in-flight UPI payments or already completed payments are never accidentally released.
- **Responses (200 OK):**
  - **Slot Released (no payment / failed payment):**
    ```json
    {
      "success": true,
      "result": "RELEASED",
      "message": "Slot released."
    }
    ```
  - **Payment In-Flight (UPI pending confirmation):**
    ```json
    {
      "success": true,
      "result": "PAYMENT_PROCESSING",
      "message": "Your payment is being confirmed. Please don't pay again."
    }
    ```
  - **Payment Already Captured / Authorized:**
    ```json
    {
      "success": true,
      "result": "PAID",
      "message": "Payment received. Your booking is confirmed.",
      "bookingId": "VLB-2026NOV123456"
    }
    ```
  - **Razorpay Error or Timeout (Hold kept for safety):**
    ```json
    {
      "success": true,
      "result": "HOLD_KEPT",
      "message": "We couldn't confirm the payment status right now. The slot will be released automatically in a few minutes."
    }
    ```
  - **Already Closed / Expired:**
    ```json
    {
      "success": true,
      "result": "ALREADY_CLOSED",
      "status": "EXPIRED"
    }
    ```
- **Error Responses:**
  - `404 Not Found`: If checkout does not exist or belongs to another user (`{ "success": false, "message": "Checkout not found." }`).

---

#### G. Advocate My Appointments (`GET /api/advocate/appointments`)
- **Headers:** `Authorization: Bearer {{advocate_token}}`
- **Query Params:** `?filter=UPCOMING&page=1&limit=10`
- **Response (200 OK):**
```json
{
  "success": true,
  "counts": {
    "upcoming": 1,
    "pastDue": 0,
    "completed": 4,
    "refunded": 0,
    "all": 5
  },
  "appointments": [
    {
      "id": "ef47a0f6-57ac-4e1b-a51f-e7c4c510f814",
      "bookingId": "VLB-2026J4X8K9P",
      "status": "CONFIRMED",
      "statusGroup": "UPCOMING",
      "mode": "VOICE_CALL",
      "durationMinutes": 15,
      "startAt": "2026-10-25T06:00:00.000Z",
      "endAt": "2026-10-25T06:15:00.000Z",
      "subject": "Property & Real Estate Dispute",
      "notes": "Need advice regarding ancestral property partition",
      "advocateFee": 510,
      "advocateFeePaise": 51000,
      "user": {
        "id": "user-uuid",
        "fullName": "Rahul Verma",
        "phone": "9876543210",
        "email": "rahul.verma@example.com",
        "profilePhotoUrl": null
      },
      "canComplete": false,
      "completedAt": null,
      "createdAt": "2026-10-24T09:50:00.000Z"
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 10,
    "total": 1,
    "totalPages": 1,
    "hasNextPage": false
  }
}
```

---

#### H. Mark Appointment Complete (`PATCH /api/advocate/appointments/:id/complete`)
- **Headers:** `Authorization: Bearer {{advocate_token}}`
- **Response (200 OK):**
```json
{
  "success": true,
  "message": "Appointment marked as completed successfully.",
  "appointment": {
    "id": "ef47a0f6-57ac-4e1b-a51f-e7c4c510f814",
    "bookingId": "VLB-2026J4X8K9P",
    "status": "COMPLETED",
    "completedAt": "2026-10-25T06:20:00.000Z"
  }
}
```

---

#### I. Admin Advocate Bookings List (`GET /api/admin/advocate-bookings`)
- **Headers:** `Authorization: Bearer {{admin_token}}` (requires `advocate_bookings:view`)
- **Query Params:** `?page=1&limit=10&search=VLB-2026`
- **Response (200 OK):**
```json
{
  "success": true,
  "counts": {
    "all": 12,
    "confirmed": 5,
    "completed": 4,
    "refunded": 1,
    "cancelled": 0,
    "hold": 2
  },
  "bookings": [
    {
      "id": "ef47a0f6-57ac-4e1b-a51f-e7c4c510f814",
      "bookingId": "VLB-2026J4X8K9P",
      "status": "CONFIRMED",
      "mode": "VOICE_CALL",
      "durationMinutes": 15,
      "startAt": "2026-10-25T06:00:00.000Z",
      "endAt": "2026-10-25T06:15:00.000Z",
      "subject": "Property & Real Estate Dispute",
      "pricing": {
        "fee": 510,
        "gst": 91.8,
        "platformFee": 25,
        "totalAmount": 626.8
      },
      "user": {
        "id": "user-uuid",
        "fullName": "Rahul Verma",
        "phone": "9876543210",
        "email": "rahul.verma@example.com"
      },
      "advocate": {
        "id": "adv-uuid",
        "fullName": "Adv. Priya Patel",
        "phone": "9811223344",
        "email": "adv.priya@example.com"
      },
      "payment": {
        "id": "pay-uuid",
        "status": "PAID",
        "razorpayOrderId": "order_XXXXX12345",
        "razorpayPaymentId": "pay_YYYYY67890",
        "paidAt": "2026-10-24T09:55:00.000Z"
      },
      "createdAt": "2026-10-24T09:50:00.000Z"
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 10,
    "total": 1,
    "totalPages": 1,
    "hasNextPage": false
  }
}
```

---

### 7. Error Reference Table

| Code | Status | Message / Reason | Action |
|---|---|---|---|
| `INVALID_DURATION` | `400 Bad Request` | `Duration must be in steps of 15 minutes.` | Duration must be an integer multiple of 15 min and >= 15 min. |
| `INVALID_DURATION` | `400 Bad Request` | `The booking must end on the same day.` | Booking end time cannot cross 24:00 midnight IST of the same start date. |
| `INVALID_DURATION` | `400 Bad Request` | `Office visit duration is fixed by the advocate.` | `IN_PERSON` visits are not extendable and duration cannot be customized. |
| `AMOUNT_TOO_HIGH` | `400 Bad Request` | `This booking is too long to pay in one payment. Please choose a shorter duration.` | Total booking amount exceeds Razorpay max payment limit (default ₹5,00,000). |
| `ADVOCATE_NOT_BOOKABLE` | `400 Bad Request` | `Advocate is currently not available for bookings.` | Advocate is inactive, not approved, pending deletion, or has no fees configured. |
| `MODE_NOT_AVAILABLE` | `400 Bad Request` | `The selected mode (<MODE>) is not offered by this advocate.` | Advocate has not set a positive fee for this mode. |
| `INVALID_SLOT` | `400 Bad Request` | `Slot start time minute (...) must be a multiple of 15 minutes.` / `must be at least 30 minutes in future` | Check slot alignment, lead time, and max 30-day window. |
| `SLOT_TAKEN` | `409 Conflict` | `The advocate is not available for the full {N} minutes. Please choose a shorter duration or another time.` | Advocate has a conflicting confirmed booking or active hold covering all or part of the requested time range. |
| `USER_SLOT_CONFLICT` | `400 Bad Request` | `You already have another consultation scheduled during this time slot.` | User cannot double-book themselves across advocates. Check My Bookings. |
| `PAYMENT_PROCESSING` | `409 Conflict` | `Your previous payment is still being processed by the bank. Please wait — do not pay again.` | Wait for bank processing or retry verification after a few seconds. |
| `ALREADY_PAID` | `200 OK` | `Payment for this appointment was already completed.` | Order was already confirmed. Refresh booking status. |
| `INVALID_SIGNATURE` | `400 Bad Request` | `Invalid payment signature.` | Razorpay HMAC SHA256 signature does not match secret. |

---

### 8. Postman Testing Workflow: Duration Extension & Slot Locking

Use this step-by-step Postman flow to verify +15 min extensions, full-interval locking, same-day rules, and HOLD release:

#### Step 1: Discover Booking Options & Extension Metadata
- Send `GET {{BACKEND_URL}}/api/advocates/{{advocate_id}}/booking-options`.
- **Verify:**
  - `VOICE_CALL` and `VIDEO_CALL` include `"extendable": true`, `"stepMinutes": 15`, `"minDurationMinutes": 15`, `"pricePerStep": <price>`.
  - `IN_PERSON` includes `"extendable": false`, `"stepMinutes": null`, `"minDurationMinutes": <officeVisitDurationMinutes>`, `"pricePerStep": null`.

#### Step 2: Quote Duration Steps (15, 30, 45 min)
- Send `POST {{BACKEND_URL}}/api/advocates/{{advocate_id}}/booking-quote` with:
  - 15 min: `{"mode": "VOICE_CALL", "startAt": "2026-11-05T04:30:00.000Z", "durationMinutes": 15}` $\rightarrow$ fee ₹510, total ₹626.80.
  - 30 min: `{"mode": "VOICE_CALL", "startAt": "2026-11-05T04:30:00.000Z", "durationMinutes": 30}` $\rightarrow$ fee ₹1,020, GST ₹183.60, platform fee ₹25, total ₹1,228.60 (`122860 paise`).
  - 45 min: `{"mode": "VOICE_CALL", "startAt": "2026-11-05T04:30:00.000Z", "durationMinutes": 45}` $\rightarrow$ fee ₹1,530, GST ₹275.40, platform fee ₹25, total ₹1,830.40.
- **Verify:** Platform fee is charged once (₹25), GST is 18% on fee, and `endAt` reflects `startAt + durationMinutes`.

#### Step 3: Checkout for 30 Min & Inspect Busy Slots
- Send `POST {{BACKEND_URL}}/api/user/advocate-bookings/checkout` with `durationMinutes: 30` (e.g. `startAt: 10:00 AM IST` $\rightarrow$ `endAt: 10:30 AM IST`).
- Verify response returns `201 Created` with `booking.durationMinutes: 30` and `booking.endAt: "10:30"`.
- Send `GET {{BACKEND_URL}}/api/advocates/{{advocate_id}}/busy-slots?date=YYYY-MM-DD`.
- **Verify:** The busy slot list shows the full range `10:00:00.000Z` to `10:30:00.000Z`.

#### Step 4: Another User Quote at 10:15 (Overlapping Slot)
- From another user or unauthenticated client, send `POST {{BACKEND_URL}}/api/advocates/{{advocate_id}}/booking-quote` for `startAt: 10:15 AM IST` (15 min).
- **Verify:** Fails with `409 Conflict`, `code: "SLOT_TAKEN"`, message: `"The advocate is not available for the full 15 minutes. Please choose a shorter duration or another time."`

#### Step 5: Extend Slot When Next Slot is Partially Booked
- Suppose slot 10:30 is already booked by another user.
- A user requests a 45-min booking starting at `10:00 AM IST` (which would end at `10:45 AM IST`).
- **Verify:** Fails with `409 Conflict`, `code: "SLOT_TAKEN"`, message: `"The advocate is not available for the full 45 minutes. Please choose a shorter duration or another time."`

#### Step 6: In-Person with Custom Duration Rejected
- Send `POST {{BACKEND_URL}}/api/advocates/{{advocate_id}}/booking-quote` with `mode: "IN_PERSON"` and `durationMinutes: 30` (where advocate's fixed duration is 60).
- **Verify:** Fails with `400 Bad Request`, `code: "INVALID_DURATION"`, message: `"Office visit duration is fixed by the advocate."`

#### Step 7: Booking Crossing Midnight IST Rejected
- Send quote/checkout for `startAt: 23:45 IST` with `durationMinutes: 30` (ends at `00:15 IST` next day).
- **Verify:** Fails with `400 Bad Request`, `code: "INVALID_DURATION"`, message: `"The booking must end on the same day."`

#### Step 8: Backward Compatibility When Duration is Omitted
- Send `POST {{BACKEND_URL}}/api/advocates/{{advocate_id}}/booking-quote` without `durationMinutes`.
- **Verify:** Automatically defaults to `15` for Voice/Video and exact advocate visit duration for In-Person.

#### Step 9: Change Duration on Checkout Retry (Old HOLD Released)
- User calls checkout for 10:00 AM with `durationMinutes: 15` (creates HOLD A for 15 min).
- User decides to change to `durationMinutes: 30` and calls checkout again for 10:00 AM with `durationMinutes: 30`.
- **Verify:**
  - Old 15-min HOLD A is cancelled/marked `EXPIRED` within the transaction.
  - New 30-min HOLD B is created with new Razorpay order for ₹1,228.60.
  - No `USER_SLOT_CONFLICT` error is raised against the user's own old hold.
5. Verify detail includes payment attempts, razorpay IDs, refund status, and event timeline.

#### Step 13: Admin Refund
1. Send `POST {{BACKEND_URL}}/api/payments/admin/refund` with `{ "paymentId": "<payment_id>", "reason": "Advocate unavailable" }`.
2. Verify payment status updates to `REFUNDED` and booking status updates to `REFUNDED`.
3. Verify the appointment now appears under `?filter=REFUNDED` in advocate appointments and `statusGroup: "CANCELLED"` in user My Bookings.

---

### 9. Safe Hold Release & "Payment Popup Closed" Workflow

#### 1. Background & The UPI Race Condition Guard
When a user begins booking an advocate, a temporary `HOLD` is placed on the slot for 10 minutes (`ADVOCATE_BOOKING_HOLD_MINUTES`) to prevent double-booking. When users close or dismiss the Razorpay modal on the client side:
- **Closing the popup does NOT mean no payment occurred.** For UPI or net banking transactions, the payment may already be authorized on the user's mobile app and captured seconds later.
- Releasing the slot blindly without querying Razorpay could result in User B booking the same slot, causing a race condition and duplicate booking.
- Therefore, the cancel API (`POST /api/user/advocate-bookings/checkout/:checkoutId/cancel`) queries Razorpay via `orders.fetchPayments(orderId)` before releasing any slot.

#### 2. The 5 Cancel Result States
1. **`RELEASED`**: Razorpay confirms no payment attempts exist, or all attempts failed. Slot is immediately freed by updating booking and payment to `EXPIRED` (`failureReason: 'USER_CANCELLED'`).
2. **`PAYMENT_PROCESSING`**: Razorpay reports a payment attempt in `created` status (in-flight UPI). Hold is preserved to prevent double booking.
3. **`PAID`**: Razorpay reports payment as `captured` or `authorized`. Payment is synced, booking confirmed, and assigned a `bookingId`.
4. **`HOLD_KEPT`**: Razorpay request timed out (5s limit) or errored. The hold is safely kept and will expire naturally via lazy check or cron.
5. **`ALREADY_CLOSED`**: The checkout or booking was already closed (`EXPIRED` or `FAILED`). Idempotent response.

#### 3. Own-Hold Rules (Quote, Checkout, Busy Slots)
- **Same Slot & Same Configuration:** If the same user retries checkout for the same advocate, start time, mode, and duration, the existing Razorpay order and HOLD are reused.
- **Starting a New Checkout for Another Slot:** Any other active HOLDs for this user across any advocate are automatically checked with Razorpay:
  - If paid or in-flight $\rightarrow$ aborts with `409 Conflict` (`PAYMENT_PROCESSING`).
  - If no payments or failed $\rightarrow$ auto-released (`EXPIRED`).
- **Conflict Checks (`checkUserSlotConflict` & `isSlotFree`):** The user's own active replaceable holds are excluded from triggering `USER_SLOT_CONFLICT` or `SLOT_TAKEN` during quote and checkout.
- **Busy Slots (`GET /api/advocates/:id/busy-slots?date=YYYY-MM-DD`):**
  - **Anonymous requests:** Return `busy: [{ startAt, endAt }]` including all confirmed and held slots.
  - **Authenticated requests (with User Bearer Token):** The user's own active HOLDs are separated into `myHolds: [{ startAt, endAt, checkoutId, expiresAt }]` and excluded from `busy`, enabling frontend to display the user's reserved slot distinctly.

#### 4. Late Payment Safety Net (`syncPaymentFromRazorpay`)
If a payment arrives for an appointment whose hold has already expired or been released:
1. Re-check slot availability inside transaction with advocate row lock (`SELECT ... FOR UPDATE`).
2. **If slot is still free:** Confirm booking (`status: 'CONFIRMED'`), assign `bookingId`, send confirmation emails, and log earnings.
3. **If slot was taken by someone else:** Update booking to `REFUND_PENDING` with reason `SLOT_NO_LONGER_AVAILABLE`, update payment to `FAILED`, and trigger an immediate full auto-refund via Razorpay API.

#### 5. Environment Variable Reference
- `ADVOCATE_BOOKING_HOLD_MINUTES`: Duration (in minutes) of active slot reservation. Default is `10`. Valid integer range is `3` to `30`. Any out-of-range value logs a warning and defaults to `10`.

#### 6. Postman Testing Guide (Razorpay Test Mode)
1. **Scenario 1 (Cancel without paying $\rightarrow$ Instant Release):**
   - Call checkout $\rightarrow$ note `checkoutId` and slot `startAt`.
   - Call `GET /api/advocates/:id/busy-slots` $\rightarrow$ slot is marked in `busy`.
   - Call `POST /api/user/advocate-bookings/checkout/:checkoutId/cancel` $\rightarrow$ returns `200` with `"result": "RELEASED"`.
   - Call `GET /api/advocates/:id/busy-slots` $\rightarrow$ slot is immediately free!
2. **Scenario 2 (Immediate Re-booking by Same User):**
   - Book a slot, cancel it via the cancel API, then immediately call quote or checkout again for the same slot $\rightarrow$ succeeds without conflict.
3. **Scenario 3 (Pay then Cancel $\rightarrow$ Booking Confirmed):**
   - Call checkout $\rightarrow$ simulate or complete payment in Razorpay test mode.
   - Call cancel API $\rightarrow$ returns `200` with `"result": "PAID"`, `"bookingId": "VLB-..."` and booking is confirmed.
4. **Scenario 4 (Idempotent Cancel):**
   - Call cancel API on an already released checkout $\rightarrow$ returns `"result": "ALREADY_CLOSED"`, `"status": "EXPIRED"`.
5. **Scenario 5 (Unauthorized Cancel $\rightarrow$ 404):**
   - Attempt to call cancel API with User B's token on User A's `checkoutId` $\rightarrow$ returns `404 Not Found`.
6. **Scenario 6 (Auto-release of Hold A when Booking Slot B):**
   - Create checkout for Slot A (10:00 AM).
   - Create checkout for Slot B (11:00 AM).
   - Slot A is automatically checked with Razorpay and released.
7. **Scenario 7 (Late Payment Simulation):**
   - Create checkout for Slot A $\rightarrow$ cancel it.
   - Another user books Slot A $\rightarrow$ Slot A is taken.
   - Webhook or sync runs for original payment $\rightarrow$ system auto-refunds original user with `SLOT_NO_LONGER_AVAILABLE`.

---

## 33. Aadhaar OTP Verification (IDSPay) — Postman Guide

### 1. Overview & Architecture
VakeelSetu supports two methods for advocate Aadhaar identity verification:
1. **Aadhaar OTP Flow (Auto-Verification via IDSPay)**:
   - User inputs their 12-digit Aadhaar number in the registration wizard.
   - Backend calls IDSPay Auto-Verification (`/srv2/digital-kyc/aadhar/auto-verification` with `methodName: "getotp"`).
   - UIDAI sends an SMS OTP directly to the mobile linked with that Aadhaar.
   - User submits the 6-digit OTP along with the `reference_id`.
   - Backend calls IDSPay with `methodName: "validateotp"` to verify identity.
2. **DigiLocker Flow (IDSPay Digital KYC)**:
   - Initiates a DigiLocker session via `POST /api/auth/advocate/aadhaar/initiate`.
   - User authenticates via the DigiLocker consent portal and redirects back to complete verification via `POST /api/auth/advocate/aadhaar/verify`.

> [!NOTE]
> **Provider Notice:** UIDAI has officially discontinued Aadhaar Offline e-KYC (OKYC). Sandbox's `/kyc/aadhaar/okyc/otp` endpoint is deprecated and returns HTTP 410 Gone. The OTP flow is now powered by **IDSPay Auto-Verification**. The legacy `sandbox` provider code is retained only for reference and rollback.

---

### 2. Environment Variables & Provider Switching
To configure the OTP verification provider:

| Variable Name | Description | Example / Default |
|---|---|---|
| `AADHAAR_OTP_PROVIDER` | Active provider: `idspay`, `sandbox`, or `mock` | `idspay` |
| `AADHAAR_OTP_TIMEOUT_MS` | HTTP timeout in milliseconds | `20000` |
| `IDSPAY_BASE_URL` | Base API URL of IDSPay | `https://javabackend.idspay.in/api/v1/prod` |
| `IDSPAY_API_ID` | Your IDSPay API ID | Set in `.env` / Vercel |
| `IDSPAY_API_KEY` | Your IDSPay API Key | Set in `.env` / Vercel |
| `IDSPAY_TOKEN_ID` | Your IDSPay Token ID | Set in `.env` / Vercel |
| `IDSPAY_AADHAAR_OTP_PATH` | Path for auto-verification | `/srv2/digital-kyc/aadhar/auto-verification` |

> [!IMPORTANT]
> **Production Safety:** If `NODE_ENV=production` and `AADHAAR_OTP_PROVIDER=mock`, the backend logs a critical error on startup and rejects all OTP requests with `HTTP 503`. Mock testing is only permitted in local development and automated testing environments.

---

### 3. API Endpoints Reference

#### Step 1: Generate Aadhaar OTP
**`POST {{BACKEND_URL}}/api/auth/advocate/aadhaar/otp/generate`**

**Request Body:**
```json
{
  "registrationId": "0536adf1-b64f-4f3d-bfb9-676d8f964486",
  "aadhaar_number": "123456789012"
}
```

**Success Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Aadhaar verification OTP sent successfully.",
  "reference_id": "16746854"
}
```

**Cooldown Active (`429 Too Many Requests`):**
```json
{
  "success": false,
  "message": "Please wait before requesting another OTP.",
  "retryAfterSeconds": 58
}
```

---

#### Step 2: Verify Aadhaar OTP
**`POST {{BACKEND_URL}}/api/auth/advocate/aadhaar/otp/verify`**

**Request Body:**
```json
{
  "registrationId": "0536adf1-b64f-4f3d-bfb9-676d8f964486",
  "reference_id": "16746854",
  "otp": "123456"
}
```

**Success Response (`200 OK`):**
```json
{
  "success": true,
  "aadhaarVerified": true,
  "message": "Aadhaar verified successfully."
}
```

**Invalid OTP Response (`400 Bad Request`):**
```json
{
  "success": false,
  "message": "Invalid OTP.",
  "remainingAttempts": 2,
  "blocked": false,
  "blockedUntil": null
}
```

**Session Blocked After 3 Failed Attempts (`403 Forbidden`):**
```json
{
  "success": false,
  "message": "Aadhaar verification is temporarily blocked. Please try again after 24 hours.",
  "remainingAttempts": 0,
  "blocked": true,
  "blockedUntil": "2026-10-29T14:30:00.000Z"
}
```

---

### 4. Normalized Error Mapping Matrix

| Normalized Reason | HTTP Status | Response Message | Counts as Failed Attempt? |
|---|---|---|---|
| `INVALID_AADHAAR` | 400 | Invalid Aadhaar Number or Aadhaar not registered. | No |
| `NO_MOBILE_LINKED` | 400 | No mobile number is linked with this Aadhaar. Please use DigiLocker verification. | No |
| `RATE_LIMITED` / Cooldown | 429 | Please wait before requesting another OTP. (+ `retryAfterSeconds`) | No |
| `INVALID_OTP` | 400 (403 on max) | Invalid OTP. (+ `remainingAttempts`, `blocked`, `blockedUntil`) | **Yes** |
| `OTP_EXPIRED` | 400 | OTP expired. Please request a new OTP. | No |
| `PROVIDER_ERROR` | 502 | Aadhaar verification service is temporarily unavailable. Please try again. | No |
| Missing Env Var | 503 | Aadhaar verification is temporarily unavailable. | No |

---

### 5. Postman Testing Flow (Step-by-Step)
1. **Start Advocate Registration:**
   - Call `POST /api/auth/advocate/register/start` with email.
   - Save the returned `registrationId`.
2. **Generate Aadhaar OTP:**
   - Call `POST /api/auth/advocate/aadhaar/otp/generate` with `{ "registrationId": "{{registrationId}}", "aadhaar_number": "123456789012" }`.
   - Save the returned `reference_id`.
3. **Verify Resend Cooldown:**
   - Immediately invoke `POST /api/auth/advocate/aadhaar/otp/generate` again within 60s.
   - Verify `429 Too Many Requests` with `retryAfterSeconds`.
4. **Submit Invalid Reference ID:**
   - Call `POST /api/auth/advocate/aadhaar/otp/verify` with `"reference_id": "invalid-ref"`.
   - Verify `400 Bad Request` ("Invalid or expired OTP session. Please request a new OTP.").
5. **Submit Wrong OTP:**
   - Call `POST /api/auth/advocate/aadhaar/otp/verify` with `"otp": "000000"`.
   - Verify `400 Bad Request` ("Invalid OTP.") and verify `remainingAttempts` drops to `2`.
6. **Submit Valid OTP:**
   - Call `POST /api/auth/advocate/aadhaar/otp/verify` with correct OTP.
   - Verify `200 OK` with `{ "success": true, "aadhaarVerified": true }`.

---

## 34. Advocate Profile Change Approval (Registration Office + Sensitive Edit Profile Workflow)

### 1. Overview & Architecture

To protect clients from unvetted fee spikes, misleading experience claims, or arbitrary location shifts while keeping harmless profile updates friction-free, VakeelSetu implements an **Approval-Gated Edit Profile Workflow**:

1. **One Unified Edit API (`PATCH /api/advocate/profile`):**
   - Advocates make **all** profile edits from "Edit Profile" through a single API accepting JSON or `multipart/form-data`.
   - The separate `PUT /api/advocate/profile/office` route and separate admin office-change endpoints have been **removed**.
   - `POST /api/advocate/profile/photo` is retained as a compatibility alias of `PATCH /api/advocate/profile` with `profilePhoto`.
2. **Approval-Field List vs Direct-Field List:**
   - **Approval Fields (14 sensitive fields):**
     - **Experience:** `experienceYears` (alias `experience`)
     - **About:** `about` (alias `bio`, 50–500 words)
     - **Consultation Pricing & Duration:** `voiceCallPricePer15Min`, `videoCallPricePer15Min`, `offlineVisitingFee`, `officeVisitDurationMinutes` (legacy per-minute fields are rejected with `400 Bad Request`)
     - **Profile Photo:** `profilePhoto` (file upload)
     - **Office & Location:** `officeAddress` (10–500 chars), `pincode` (6 digits), `city`, `state`, `officeLatitude`, `officeLongitude`, `officePhoto` (file upload)
   - **Direct Fields (immediate live update):**
     - `casesHandled`, `practiceAreas` (alias `practiceAreaIds`), `bestPracticeArea`, `topCourtPractised`, `courtPractice`, `languagesSpoken` (alias `languages`), `fullName`, `gender`.
3. **Rules by Advocate Approval Status:**
   - **Non-Approved Advocates (`PENDING` / `REJECTED` / `DRAFT`):** All edits (direct and approval fields) save directly to live fields. Photos are replaced immediately, office coordinates sync to `latitude` / `longitude`, and the whole profile is reviewed together during initial bar enrollment verification.
   - **Approved Advocates (`APPROVED`):**
     - Direct fields go live immediately.
     - Approval fields do **not** touch live fields; they diff against live values and are saved into a private **draft** (`pendingProfileChange`).
     - Live values remain visible on public listings, public profile, and booking quotes.
     - While changes are `SUBMITTED`, the draft is **locked** against further edits (returns `409 Conflict`). The advocate can **withdraw** the request to edit again.
     - Once approved by admin, all requested values go live together in a single transaction, office coordinates sync to live `latitude` / `longitude`, and replaced live photos are deleted from Cloudinary.
     - If rejected by admin with a reason, the draft is kept so the advocate can fix the flagged fields and resubmit.
4. **Fees and Bookings Policy:**
   - Bookings already made preserve their exact price snapshot in paise (`ratePerMinutePaise`, `feePaise`, `gstPaise`, `platformFeePaise`, `totalPaise`) stored permanently in `AdvocateBooking`.
   - New consultation fees apply only to bookings created **after** an administrator approves the profile change request.
   - All booking discovery, quotes (`booking-options`, `booking-quote`), and checkouts query the **live** advocate table columns, **never** the draft.
5. **Asset Privacy:**
   - Cloudinary public IDs (`profilePhotoPublicId`, `officePhotoPublicId`, `pendingProfileChange.profilePhoto.publicId`, `pendingProfileChange.officePhoto.publicId`) are **never returned** in any API response.

---

### 2. Lifecycle & Status Flow Diagram

```text
                  Advocate edits profile (PATCH /api/advocate/profile)
                                         │
                 ┌───────────────────────┴───────────────────────┐
                 │                                               │
           [Direct Fields]                              [Approval Fields]
           • Cases Handled                              • Experience, Bio / About
           • Practice Areas                             • Call Rates (Voice/Video)
           • Top Court & Practices                      • Offline Visiting Fee
           • Languages Spoken                           • Profile Photo
           • Full Name, Gender                          • Office Address, Pincode
                 │                                      • City, State, Coordinates
                 │                                      • Office Photo
                 ▼                                               │
         Updated LIVE instantly                                  ▼
                                                        Diff against LIVE values
                                                                 │
                                                                 ▼
                                                        Saved to DRAFT in
                                                      `pendingProfileChange`
                                                    (Status: DRAFT or REJECTED)
                                                                 │
                                    ┌────────────────────────────┼────────────────────────────┐
                                    │                            │                            │
                                    ▼                            ▼                            ▼
                          Advocate continues           Advocate discards            Advocate submits
                          editing draft               (DELETE /changes)          (POST /submit-for-approval)
                          (PATCH /profile)                       │                            │
                                                                 ▼                            ▼
                                                         Draft purged from DB       Status: SUBMITTED
                                                         Cloudinary temp photos     Draft LOCKED (409)
                                                         destroyed                            │
                                                                                              │
                                          ┌───────────────────────────────────────────────────┼────────────────────────────────────────┐
                                          │                                                   │                                        │
                                          ▼                                                   ▼                                        ▼
                                 Advocate withdraws                                  Admin Approves                           Admin Rejects
                             (POST /changes/withdraw)                        (POST .../profile-change/approve)        (POST .../profile-change/reject)
                                          │                                                   │                                        │
                                          ▼                                                   ▼                                        ▼
                                  Status: DRAFT                                      Atomic DB transaction:                  Status: REJECTED
                                  Draft UNLOCKED                                     • Requested fields -> LIVE              rejectionReason recorded
                                  Advocate can edit                                  • Old live photos deleted               Draft preserved so
                                                                                     • Draft cleared                         advocate can correct &
                                                                                     • Status -> null                        resubmit
```

---

### 3. Endpoints Reference Table

#### 3.1 Active Profile Change Endpoints

| Method | Endpoint | Access / Auth | Description |
|---|---|---|---|
| `PATCH` | `/api/advocate/profile` | Advocate (`Bearer {{advocate_token}}`) | Unified edit profile (`multipart/form-data` or `application/json`). Direct fields update live; approval fields saved to draft. Locked (409) if `SUBMITTED`. |
| `POST` | `/api/advocate/profile/submit-for-approval` | Advocate (`Bearer {{advocate_token}}`) | Submits unapproved profile registration OR submits profile change draft for admin approval. Status becomes `SUBMITTED`. |
| `POST` | `/api/advocate/profile/changes/withdraw` | Advocate (`Bearer {{advocate_token}}`) | Withdraws a `SUBMITTED` profile change request back to `DRAFT` for editing. |
| `DELETE` | `/api/advocate/profile/changes` | Advocate (`Bearer {{advocate_token}}`) | Discards the profile change draft, cleans up any draft Cloudinary photos, and resets change status. |
| `GET` | `/api/advocate/profile` | Advocate (`Bearer {{advocate_token}}`) | Returns own profile including live data and `profileChange` summary (status, submitted/updated dates, rejection reason, requested changes). |
| `POST` | `/api/advocate/profile/photo` | Advocate (`Bearer {{advocate_token}}`) | Backward-compatibility alias for profile photo upload; routes directly into `PATCH /api/advocate/profile`. |
| `GET` | `/api/admin/advocates/profile-changes` | Admin (`advocates:view`) | Lists advocate profile change requests with query filter `?status=SUBMITTED\|APPROVED\|REJECTED\|ALL` and pagination. |
| `GET` | `/api/admin/advocates/:advocateId/profile-change` | Admin (`advocates:view`) | Side-by-side comparison of current live values vs requested draft values with Google Maps comparison links. |
| `POST` | `/api/admin/advocates/:advocateId/profile-change/approve` | Admin (`advocates:edit`) | Approves submitted change request, atomically applies requested draft to live fields, and purges replaced live photos. |
| `POST` | `/api/admin/advocates/:advocateId/profile-change/reject` | Admin (`advocates:edit`) | Rejects submitted change request with required `reason` (5–500 chars), preserving draft for corrections. |

#### 3.2 Removed Legacy Endpoints

| Removed Endpoint | Replacement | Reason |
|---|---|---|
| `PUT /api/advocate/profile/office` | `PATCH /api/advocate/profile` | Office change consolidated into general profile editing. |
| `GET /api/admin/advocates/office-changes` | `GET /api/admin/advocates/profile-changes` | Replaced by general profile change queue. |
| `GET /api/admin/advocates/:id/office-change` | `GET /api/admin/advocates/:id/profile-change` | Replaced by general profile change detail endpoint. |
| `POST /api/admin/advocates/:id/office-change/approve` | `POST /api/admin/advocates/:id/profile-change/approve` | Replaced by general profile change approval. |
| `POST /api/admin/advocates/:id/office-change/reject` | `POST /api/admin/advocates/:id/profile-change/reject` | Replaced by general profile change rejection. |

---

### 4. Advocate Endpoints Guide

#### 4.1 Unified Edit Profile (`PATCH /api/advocate/profile`)
- **Headers:** `Authorization: Bearer {{advocate_token}}`
- **Content-Type:** `multipart/form-data` or `application/json`
- **Fields Supported:**
  - **Direct Fields (Live instantly):** `fullName`, `gender`, `casesHandled`, `practiceAreas`, `bestPracticeArea`, `topCourtPractised`, `courtPractice`, `languagesSpoken`.
  - **Approval Fields (Queued in draft for Approved advocates):** `experienceYears`, `about`, `voiceCallPricePer15Min`, `videoCallPricePer15Min`, `offlineVisitingFee`, `officeVisitDurationMinutes`, `profilePhoto` (file), `officeAddress`, `pincode`, `city`, `state`, `officeLatitude`, `officeLongitude`, `officePhoto` (file).
- **Validation Rules:**
  - Coordinates must be submitted together: `officeLatitude` and `officeLongitude`.
  - Regional location fields must be submitted together: `pincode`, `city`, and `state`.
  - In-person visit fields must be submitted together: `offlineVisitingFee` and `officeVisitDurationMinutes` must both be set or both null.
  - Legacy fields `latitude` and `longitude` are rejected with `400 Bad Request` ("Use officeLatitude/officeLongitude.").
  - Legacy pricing fields `voiceCallChargePerMinute`, `voiceChargePerMinute`, `videoCallChargePerMinute`, `videoChargePerMinute` are rejected with `400 Bad Request`.
  - Retired field `completeAddress` is rejected with `400 Bad Request` ("completeAddress is no longer supported. Use officeAddress.").
  - Numeric fields sent as strings via `multipart/form-data` (e.g., `"12"`, `"500.50"`) are automatically parsed into numbers.
  - JSON array strings in multipart (e.g., `practiceAreas: '["Civil", "Criminal"]'`) are automatically parsed into string arrays.
  - Diffing: If an approval field matches the advocate's current live value, it is omitted from the draft. If the draft becomes completely empty, `profileChangeStatus` is cleared to `null`.
- **Response (`200 OK` - Approved Advocate with Approval Changes):**
```json
{
  "success": true,
  "message": "Profile updated. Direct fields applied; sensitive changes saved as draft for admin approval.",
  "advocate": {
    "id": "c1f7b024-4f9e-4b42-8924-1b1574a23b32",
    "fullName": "Advocate Rajesh Sharma",
    "experienceYears": 10,
    "about": "Senior High Court advocate with civil specialization.",
    "profilePhotoUrl": "https://res.cloudinary.com/vakeelsetu/image/upload/v1720000000/advocates/old_photo.jpg",
    "officeAddress": "Chamber 12, Old Wing",
    "officeLocationUpdatedAt": "2026-10-28T10:00:00.000Z",
    "profileChange": {
      "status": "DRAFT",
      "updatedAt": "2026-10-29T10:30:00.000Z",
      "submittedAt": null,
      "reviewedAt": null,
      "rejectionReason": null,
      "requestedChanges": {
        "experienceYears": 12,
        "videoCallPricePer15Min": 750,
        "voiceCallPricePer15Min": 500,
        "officeAddress": "Chamber 204, New High Court Wing, Sector 1",
        "pincode": "110003",
        "city": "New Delhi",
        "state": "Delhi",
        "officeLatitude": 28.5855,
        "officeLongitude": 77.2285,
        "officePhotoUrl": "https://res.cloudinary.com/vakeelsetu/image/upload/v1730000000/advocates/office_draft123.jpg"
      }
    }
  }
}
```

#### 4.2 Submit for Admin Approval (`POST /api/advocate/profile/submit-for-approval`)
- **Headers:** `Authorization: Bearer {{advocate_token}}`
- **Behavior:**
  - For unapproved advocates (`approvalStatus !== 'APPROVED'`): Transitions registration profile from `DRAFT` to `SUBMITTED`.
  - For approved advocates (`approvalStatus === 'APPROVED'`): Submits the profile change draft. Validates that draft changes exist. Transitions `profileChangeStatus` from `DRAFT` / `REJECTED` to `SUBMITTED`, records `profileChangeSubmittedAt = now()`, and locks the draft against edits.
- **Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Profile change request submitted for admin approval.",
  "status": "SUBMITTED",
  "submittedAt": "2026-10-29T10:35:00.000Z",
  "requestedChanges": {
    "experienceYears": 12,
    "videoCallPricePer15Min": 750,
    "officeAddress": "Chamber 204, New High Court Wing, Sector 1"
  }
}
```

#### 4.3 Withdraw Submission (`POST /api/advocate/profile/changes/withdraw`)
- **Headers:** `Authorization: Bearer {{advocate_token}}`
- **Behavior:** Allows an advocate to withdraw a pending review request (`status === 'SUBMITTED'`) to make further corrections. Transitions status back to `DRAFT`.
- **Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Profile change request withdrawn. You can now edit your draft.",
  "status": "DRAFT",
  "profileChange": {
    "status": "DRAFT",
    "updatedAt": "2026-10-29T10:36:00.000Z",
    "requestedChanges": {
      "experienceYears": 12,
      "videoCallPricePer15Min": 750
    }
  }
}
```

#### 4.4 Discard Draft Changes (`DELETE /api/advocate/profile/changes`)
- **Headers:** `Authorization: Bearer {{advocate_token}}`
- **Behavior:** Discards any unapproved draft changes (`DRAFT`, `SUBMITTED`, or `REJECTED`). Automatically deletes any newly uploaded temporary photos from Cloudinary. Clears `pendingProfileChange` and all profile change tracking metadata.
- **Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Profile change draft discarded successfully."
}
```

#### 4.5 View Profile with Change Status (`GET /api/advocate/profile`)
When an advocate fetches their own profile via `GET /api/advocate/profile`, the response contains their current live data plus a `profileChange` object reflecting the state of any requested changes:

```json
{
  "success": true,
  "advocate": {
    "id": "c1f7b024-4f9e-4b42-8924-1b1574a23b32",
    "fullName": "Advocate Rajesh Sharma",
    "experienceYears": 10,
    "officeAddress": "Chamber 12, Old Wing",
    "profilePhotoUrl": "https://res.cloudinary.com/vakeelsetu/image/upload/v1720000000/advocates/old_photo.jpg",
    "profileChange": {
      "status": "SUBMITTED",
      "submittedAt": "2026-10-29T10:35:00.000Z",
      "updatedAt": "2026-10-29T10:30:00.000Z",
      "reviewedAt": null,
      "rejectionReason": null,
      "requestedChanges": {
        "experienceYears": 12,
        "videoCallPricePer15Min": 750,
        "officeAddress": "Chamber 204, New High Court Wing, Sector 1"
      }
    }
  }
}
```

#### 4.6 Photo Upload Compatibility (`POST /api/advocate/profile/photo`)
- **Headers:** `Authorization: Bearer {{advocate_token}}`
- **Body (`multipart/form-data`):** `photo` or `profilePhoto` (file ≤ 5MB)
- **Behavior:** Kept as a compatibility alias. Internally delegates directly to `PATCH /api/advocate/profile`. If the advocate is approved, uploads the photo to Cloudinary and saves the URL and public ID into `pendingProfileChange.profilePhoto` under `DRAFT` status.

---

#### 4.7 Advocate Documents (Bar Council ID card + Enrollment certificate)

Advocates must upload photos of both their **Bar Council ID card** and **Enrollment certificate** before submitting their profile for initial approval or resubmitting after rejection.

##### Rules
- **Images Only:** `JPEG`, `JPG`, `PNG`, or `WEBP` (`<= 5 MB` each). PDFs are rejected (`400`).
- **Private Storage:** Uploaded to Cloudinary as `type: "private"` under `advocates/documents/{advocateId}/`. Only `publicId`, `format`, and `uploadedAt` are stored in the database; permanent public URLs are never stored or returned.
- **Signed Viewing (10-Minute Expiry):** View URLs are generated per request using Cloudinary signed private download URLs (`expires_at = now + 10 min`). Call `GET /api/advocate/profile` (or admin detail) again to refresh an expired URL.
- **Editable Only Before Approval:** Advocates can upload or replace documents while `approvalStatus !== 'APPROVED'` (draft, `PENDING`, or `REJECTED`). Once `APPROVED`, uploads return `409` (`canChange: false`), while viewing remains available. Documents are **not** part of the post-approval profile-change workflow.
- **Already-Approved Advocates:** Existing `APPROVED` advocates are unaffected and can still view any documents on record.
- **Never Public:** Public advocate list/detail, booking, and all other non-admin/non-owner APIs never include document fields.

##### Upload Endpoint (`POST /api/advocate/profile/documents`)
- **Authentication:** `Bearer {{advocate_token}}` (Advocate only)
- **Rate Limit:** `generalLimiter`
- **Body (`multipart/form-data`):**
  - `barCouncilIdCard` (Type: `File`, optional if `enrollmentCertificate` is provided)
  - `enrollmentCertificate` (Type: `File`, optional if `barCouncilIdCard` is provided)
  - At least one file is required (`400` `"Please upload at least one document."`).
- **Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Documents uploaded.",
  "documents": {
    "barCouncilIdCard": {
      "uploaded": true,
      "uploadedAt": "2026-12-02T07:10:00.000Z",
      "viewUrl": "https://api.cloudinary.com/v1_1/...",
      "viewUrlExpiresAt": "2026-12-02T07:20:00.000Z"
    },
    "enrollmentCertificate": {
      "uploaded": false,
      "uploadedAt": null,
      "viewUrl": null,
      "viewUrlExpiresAt": null
    },
    "canChange": true
  }
}
```

##### Submit Requirement (`POST /api/advocate/profile/submit-for-approval`)
- Both `barCouncilIdCard` and `enrollmentCertificate` are required for initial submission and resubmission after rejection.
- If either (or any required profile field) is missing, returns `400`:
```json
{
  "success": false,
  "message": "Please complete your Advocate profile before submitting it for approval",
  "missingFields": ["barCouncilIdCard", "enrollmentCertificate"]
}
```

##### Viewing & Admin Fields
- **`GET /api/advocate/profile`**: Includes `documents` (with 10-minute signed `viewUrl`s and `canChange`).
- **Admin Detail (`GET /api/admin/advocates/:advocateId`)**: Includes `documents` (with 10-minute signed `viewUrl`s).
- **Admin Lists (`GET /api/admin/advocates/pending`, `GET /api/admin/advocates/rejected`)**: Include only `documentsUploaded: { barCouncilIdCard: boolean, enrollmentCertificate: boolean }` (no URLs).

##### Error Responses
- `400 Bad Request`: invalid file type (e.g., PDF), file > 5 MB, no file uploaded, or missing documents on submit (`missingFields`).
- `401 Unauthorized`: missing or invalid auth token.
- `403 Forbidden`: non-advocate token on advocate endpoints, or missing `advocates:view` permission on admin endpoints.
- `409 Conflict`: attempting to upload/replace documents after profile `approvalStatus === 'APPROVED'`.

##### Postman Flow
1. As a new/unapproved advocate, upload both files via `POST {{BASE_URL}}/api/advocate/profile/documents` (`form-data`, keys `barCouncilIdCard` and `enrollmentCertificate`, type `File`).
2. Call `GET {{BASE_URL}}/api/advocate/profile` → verify `documents` has `uploaded: true`, `viewUrl`, and `viewUrlExpiresAt` (~10 min ahead). Open `viewUrl` in a browser.
3. On a fresh advocate without documents, call `POST {{BASE_URL}}/api/advocate/profile/submit-for-approval` → `400` with `missingFields` containing `"barCouncilIdCard"` and `"enrollmentCertificate"`.
4. Upload both documents and call `POST {{BASE_URL}}/api/advocate/profile/submit-for-approval` → `200 OK`.
5. As Admin, call `GET {{BASE_URL}}/api/admin/advocates/pending` → `documentsUploaded` booleans only; call `GET {{BASE_URL}}/api/admin/advocates/:advocateId` → `documents` with signed URLs.
6. Approve the advocate, then call `POST {{BASE_URL}}/api/advocate/profile/documents` → `409 Conflict`; `GET /api/advocate/profile` still returns `documents` with `canChange: false`.
7. Call `GET {{BASE_URL}}/api/advocates/:advocateId` (public profile) → no document fields present.

---

#### 4.7 Advocate Documents (Bar Council ID card + Enrollment certificate)

Advocates must upload photos of both their **Bar Council ID card** and **Enrollment certificate** before submitting their profile for initial approval or resubmitting after rejection.

##### Rules
- **Images Only:** `JPEG`, `JPG`, `PNG`, or `WEBP` (`<= 5 MB` each). PDFs are rejected (`400`).
- **Private Storage:** Uploaded to Cloudinary as `type: "private"` under `advocates/documents/{advocateId}/`. Only `publicId`, `format`, and `uploadedAt` are stored in the database; permanent public URLs are never stored or returned.
- **Signed Viewing (10-Minute Expiry):** View URLs are generated per request using Cloudinary signed private download URLs (`expires_at = now + 10 min`). Call `GET /api/advocate/profile` (or admin detail) again to refresh an expired URL.
- **Editable Only Before Approval:** Advocates can upload or replace documents while `approvalStatus !== 'APPROVED'` (draft, `PENDING`, or `REJECTED`). Once `APPROVED`, uploads return `409` (`canChange: false`), while viewing remains available. Documents are **not** part of the post-approval profile-change workflow.
- **Already-Approved Advocates:** Existing `APPROVED` advocates are unaffected and can still view any documents on record.
- **Never Public:** Public advocate list/detail, booking, and all other non-admin/non-owner APIs never include document fields.

##### Upload Endpoint (`POST /api/advocate/profile/documents`)
- **Authentication:** `Bearer {{advocate_token}}` (Advocate only)
- **Rate Limit:** `generalLimiter`
- **Body (`multipart/form-data`):**
  - `barCouncilIdCard` (Type: `File`, optional if `enrollmentCertificate` is provided)
  - `enrollmentCertificate` (Type: `File`, optional if `barCouncilIdCard` is provided)
  - At least one file is required (`400` `"Please upload at least one document."`).
- **Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Documents uploaded.",
  "documents": {
    "barCouncilIdCard": {
      "uploaded": true,
      "uploadedAt": "2026-12-02T07:10:00.000Z",
      "viewUrl": "https://api.cloudinary.com/v1_1/...",
      "viewUrlExpiresAt": "2026-12-02T07:20:00.000Z"
    },
    "enrollmentCertificate": {
      "uploaded": false,
      "uploadedAt": null,
      "viewUrl": null,
      "viewUrlExpiresAt": null
    },
    "canChange": true
  }
}
```

##### Submit Requirement (`POST /api/advocate/profile/submit-for-approval`)
- Both `barCouncilIdCard` and `enrollmentCertificate` are required for initial submission and resubmission after rejection.
- If either (or any required profile field) is missing, returns `400`:
```json
{
  "success": false,
  "message": "Please complete your Advocate profile before submitting it for approval",
  "missingFields": ["barCouncilIdCard", "enrollmentCertificate"]
}
```

##### Viewing & Admin Fields
- **`GET /api/advocate/profile`**: Includes `documents` (with 10-minute signed `viewUrl`s and `canChange`).
- **Admin Detail (`GET /api/admin/advocates/:advocateId`)**: Includes `documents` (with 10-minute signed `viewUrl`s).
- **Admin Lists (`GET /api/admin/advocates/pending`, `GET /api/admin/advocates/rejected`)**: Include only `documentsUploaded: { barCouncilIdCard: boolean, enrollmentCertificate: boolean }` (no URLs).

##### Error Responses
- `400 Bad Request`: invalid file type (e.g., PDF), file > 5 MB, no file uploaded, or missing documents on submit (`missingFields`).
- `401 Unauthorized`: missing or invalid auth token.
- `403 Forbidden`: non-advocate token on advocate endpoints, or missing `advocates:view` permission on admin endpoints.
- `409 Conflict`: attempting to upload/replace documents after profile `approvalStatus === 'APPROVED'`.

##### Postman Flow
1. As a new/unapproved advocate, upload both files via `POST {{BASE_URL}}/api/advocate/profile/documents` (`form-data`, keys `barCouncilIdCard` and `enrollmentCertificate`, type `File`).
2. Call `GET {{BASE_URL}}/api/advocate/profile` → verify `documents` has `uploaded: true`, `viewUrl`, and `viewUrlExpiresAt` (~10 min ahead). Open `viewUrl` in a browser.
3. On a fresh advocate without documents, call `POST {{BASE_URL}}/api/advocate/profile/submit-for-approval` → `400` with `missingFields` containing `"barCouncilIdCard"` and `"enrollmentCertificate"`.
4. Upload both documents and call `POST {{BASE_URL}}/api/advocate/profile/submit-for-approval` → `200 OK`.
5. As Admin, call `GET {{BASE_URL}}/api/admin/advocates/pending` → `documentsUploaded` booleans only; call `GET {{BASE_URL}}/api/admin/advocates/:advocateId` → `documents` with signed URLs.
6. Approve the advocate, then call `POST {{BASE_URL}}/api/advocate/profile/documents` → `409 Conflict`; `GET /api/advocate/profile` still returns `documents` with `canChange: false`.
7. Call `GET {{BASE_URL}}/api/advocates/:advocateId` (public profile) → no document fields present.

---

### 5. Admin Endpoints Guide

#### 5.1 List Profile Change Requests (`GET /api/admin/advocates/profile-changes`)
- **Headers:** `Authorization: Bearer {{admin_token}}`
- **Query Parameters:**
  - `status`: Filter by `SUBMITTED` (default), `APPROVED`, `REJECTED`, or `ALL`
  - `page`: Page number (default: `1`)
  - `limit`: Items per page (default: `20`, max: `100`)
- **Response (`200 OK`):**
```json
{
  "success": true,
  "requests": [
    {
      "advocateId": "c1f7b024-4f9e-4b42-8924-1b1574a23b32",
      "fullName": "Advocate Rajesh Sharma",
      "email": "rajesh.adv@example.com",
      "phone": "9876543210",
      "barCouncilId": "D/1234/2015",
      "approvalStatus": "APPROVED",
      "profileChangeStatus": "SUBMITTED",
      "profileChangeSubmittedAt": "2026-10-29T10:35:00.000Z",
      "profileChangeUpdatedAt": "2026-10-29T10:30:00.000Z",
      "requestedFields": [
        "experienceYears",
        "videoCallPricePer15Min",
        "voiceCallPricePer15Min",
        "officeAddress",
        "officePhoto"
      ]
    }
  ],
  "pagination": {
    "total": 1,
    "page": 1,
    "limit": 20,
    "totalPages": 1
  },
  "counts": {
    "submitted": 1,
    "approved": 5,
    "rejected": 2
  }
}
```

#### 5.2 Side-by-Side Review Details (`GET /api/admin/advocates/:advocateId/profile-change`)
- **Headers:** `Authorization: Bearer {{admin_token}}`
- **Field Labels Displayed in Admin Review:**
  - `voiceCallPricePer15Min`: *"Voice Call Price (per 15 min)"*
  - `videoCallPricePer15Min`: *"Video Call Price (per 15 min)"*
  - `officeVisitDurationMinutes`: *"Office Visit Duration (minutes)"*
  - `offlineVisitingFee`: *"Office Visit Fee"*
- **Response (`200 OK`):**
```json
{
  "success": true,
  "profileChange": {
    "advocateId": "c1f7b024-4f9e-4b42-8924-1b1574a23b32",
    "fullName": "Advocate Rajesh Sharma",
    "email": "rajesh.adv@example.com",
    "phone": "9876543210",
    "barCouncilId": "D/1234/2015",
    "approvalStatus": "APPROVED",
    "status": "SUBMITTED",
    "submittedAt": "2026-10-29T10:35:00.000Z",
    "updatedAt": "2026-10-29T10:30:00.000Z",
    "reviewedAt": null,
    "rejectionReason": null,
    "current": {
      "experienceYears": 10,
      "about": "Senior High Court advocate with civil specialization.",
      "voiceCallPricePer15Min": 450,
      "videoCallPricePer15Min": 750,
      "offlineVisitingFee": 1000,
      "officeVisitDurationMinutes": 60,
      "profilePhotoUrl": "https://res.cloudinary.com/vakeelsetu/image/upload/v1720000000/advocates/old_photo.jpg",
      "officeAddress": "Chamber 12, Old Wing",
      "pincode": "110001",
      "city": "New Delhi",
      "state": "Delhi",
      "officeLatitude": 28.6139,
      "officeLongitude": 77.2090,
      "officePhotoUrl": "https://res.cloudinary.com/vakeelsetu/image/upload/v1720000000/advocates/old_office.jpg",
      "googleMapsUrl": "https://www.google.com/maps/search/?api=1&query=28.6139,77.209"
    },
    "requested": {
      "experienceYears": 12,
      "videoCallPricePer15Min": 900,
      "voiceCallPricePer15Min": 600,
      "officeAddress": "Chamber 204, New High Court Wing, Sector 1",
      "pincode": "110003",
      "city": "New Delhi",
      "state": "Delhi",
      "officeLatitude": 28.5855,
      "officeLongitude": 77.2285,
      "officePhotoUrl": "https://res.cloudinary.com/vakeelsetu/image/upload/v1730000000/advocates/office_draft123.jpg",
      "googleMapsUrl": "https://www.google.com/maps/search/?api=1&query=28.5855,77.2285"
    }
  }
}
```

#### 5.3 Approve Profile Change (`POST /api/admin/advocates/:advocateId/profile-change/approve`)
- **Headers:** `Authorization: Bearer {{admin_token}}`
- **Behavior:**
  - Requires `status === 'SUBMITTED'`.
  - Applies all requested draft values to the live advocate scalar columns in an atomic transaction.
  - If office coordinates were updated, syncs `latitude` = `officeLatitude` and `longitude` = `officeLongitude`.
  - Sets `profileChangeStatus = 'APPROVED'`, `profileChangeReviewedAt = now()`, `profileChangeReviewedBy = admin.id`, and clears `pendingProfileChange = null`.
  - Asynchronously purges replaced old live photos from Cloudinary.
  - Retains all existing booking rates in paise on past `AdvocateBooking` records.
- **Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Advocate profile changes approved and applied successfully.",
  "advocate": {
    "id": "c1f7b024-4f9e-4b42-8924-1b1574a23b32",
    "experienceYears": 12,
    "videoCallPricePer15Min": 750,
    "officeAddress": "Chamber 204, New High Court Wing, Sector 1",
    "officeLocationUpdatedAt": "2026-10-29T10:40:00.000Z"
  }
}
```

#### 5.4 Reject Profile Change (`POST /api/admin/advocates/:advocateId/profile-change/reject`)
- **Headers:** `Authorization: Bearer {{admin_token}}`
- **Body (`application/json`):**
```json
{
  "reason": "The uploaded office photo is unclear. Please provide a high-resolution photo showing the chamber entrance and nameplate."
}
```
- **Behavior:**
  - Requires `status === 'SUBMITTED'`.
  - Requires `reason` between 5 and 500 characters.
  - Sets `profileChangeStatus = 'REJECTED'`, `profileChangeRejectionReason = reason`, `profileChangeReviewedAt = now()`, `profileChangeReviewedBy = admin.id`.
  - Preserves `pendingProfileChange` draft so the advocate can view the rejection reason, fix the flagged fields, and resubmit without re-entering all other fields.
- **Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Advocate profile change request rejected.",
  "rejectionReason": "The uploaded office photo is unclear. Please provide a high-resolution photo showing the chamber entrance and nameplate."
}
```

---


### 6. Error Reference Table

| Status | Error Condition | Message |
|---|---|---|
| `400 Bad Request` | Missing coordinate counterpart (`officeLatitude` without `officeLongitude` or vice-versa) | `officeLatitude and officeLongitude must be provided together.` |
| `400 Bad Request` | Missing regional counterpart (`pincode`, `city`, `state` not provided together) | `pincode, city, and state must be provided together.` |
| `400 Bad Request` | Legacy coordinates passed (`latitude` / `longitude`) | `Use officeLatitude/officeLongitude.` |
| `400 Bad Request` | No changes or empty body in `PATCH /api/advocate/profile` | `No fields provided for update.` |
| `400 Bad Request` | Calling `submit-for-approval` with no draft changes | `No pending profile changes to submit for approval.` |
| `400 Bad Request` | Rejection reason missing or too short (< 5 chars) | `Rejection reason must be at least 5 characters.` |
| `400 Bad Request` | Invalid image mime type or file size > 5MB | `Invalid file format...` / `File size exceeds the 5MB limit.` |
| `401 Unauthorized` | Missing or invalid JWT Bearer token | `Authentication failed. Token missing or invalid.` |
| `403 Forbidden` | Non-admin calls `/api/admin/advocates/profile-changes/*` | `Access forbidden. Insufficient permissions.` |
| `404 Not Found` | Advocate ID not found or no pending profile change | `Advocate not found.` / `No profile change request found for this advocate.` |
| `404 Not Found` | Calling legacy `PUT /api/advocate/profile/office` | `Route not found - PUT /api/advocate/profile/office` |
| `409 Conflict` | Advocate edits profile while request is `SUBMITTED` | `Your profile changes are currently submitted and under review. Please withdraw the request before making further edits.` |
| `409 Conflict` | Advocate calls `submit-for-approval` when already `SUBMITTED` | `Profile change request is already submitted and under review.` |
| `409 Conflict` | Advocate calls `withdraw` when status is not `SUBMITTED` | `Cannot withdraw. Profile change status is DRAFT (expected SUBMITTED).` |
| `409 Conflict` | Admin calls `approve` or `reject` when status is not `SUBMITTED` | `This advocate does not have a submitted profile change request (status: DRAFT).` |

---

### 7. Step-by-Step Postman Testing Flow

```text
[Direct Live Edits]
PATCH /api/advocate/profile { "casesHandled": 85 } ───> LIVE immediately (200 OK)
           │
           ▼
[Sensitive Changes Draft]
PATCH /api/advocate/profile (multipart: experienceYears=12, officePhoto=file) ───> Saved as DRAFT in pendingProfileChange
           │
           ▼
[Submit for Review]
POST /api/advocate/profile/submit-for-approval ───> Status: SUBMITTED (200 OK)
           │
           ├─ (Optional) Test Lock: PATCH /profile ───> 409 Conflict (Locked)
           │
           ├─ (Optional) Test Withdraw: POST /changes/withdraw ───> Status: DRAFT, unlocked
           │                             POST /submit-for-approval ───> Re-submitted
           ▼
[Admin Review Queue]
GET  /api/admin/advocates/profile-changes?status=SUBMITTED ───> Lists pending requests
GET  /api/admin/advocates/{{advocateId}}/profile-change ───> Side-by-side comparison + Google Maps links
           │
           ├─ [Path A: Admin Approves]
           │  POST /api/admin/advocates/{{advocateId}}/profile-change/approve
           │  • Live fields updated with draft values
           │  • Coordinates synced to live `latitude`/`longitude`
           │  • Status cleared; replaced photos purged from Cloudinary
           │
           └─ [Path B: Admin Rejects]
              POST /api/admin/advocates/{{advocateId}}/profile-change/reject { "reason": "Photo unclear." }
              • Live fields remain unchanged
              • Status set to REJECTED with rejection reason
              • Draft preserved for advocate to correct and resubmit
```

1. **Verify Direct Profile Fields Update Live:**
   - Send `PATCH {{BACKEND_URL}}/api/advocate/profile` as JSON with `{ "casesHandled": 85, "languagesSpoken": ["English", "Hindi", "Marathi"] }`.
   - Verify `200 OK`. `casesHandled` updates live immediately without affecting `profileChange`.
2. **Submit Sensitive Fields as Draft:**
   - Send `PATCH {{BACKEND_URL}}/api/advocate/profile` as `multipart/form-data` with:
     - `experienceYears`: `12`
     - `videoCallPricePer15Min`: `750`
     - `voiceCallPricePer15Min`: `450`
     - `officeAddress`: `Chamber 204, New High Court Wing, Sector 1`
     - `pincode`: `110003`
     - `city`: `New Delhi`
     - `state`: `Delhi`
     - `officeLatitude`: `28.5855`
     - `officeLongitude`: `77.2285`
     - `officePhoto`: Select an image file.
   - Verify `200 OK`. Live advocate fields remain unchanged; `profileChange.status` is `"DRAFT"` and `requestedChanges` contains the sensitive fields.
3. **Verify Draft Lock:**
   - Send `POST {{BACKEND_URL}}/api/advocate/profile/submit-for-approval`.
   - Verify `200 OK` with `"status": "SUBMITTED"`.
   - Now send `PATCH {{BACKEND_URL}}/api/advocate/profile` with `{ "about": "Attempted edit" }`.
   - Verify `409 Conflict` with `"Your profile changes are currently submitted and under review."`.
4. **Test Withdrawal:**
   - Send `POST {{BACKEND_URL}}/api/advocate/profile/changes/withdraw`.
   - Verify `200 OK` with `"status": "DRAFT"`.
   - Send `PATCH {{BACKEND_URL}}/api/advocate/profile` with `{ "about": "Updated about text" }`.
   - Verify `200 OK` (draft successfully updated).
   - Send `POST {{BACKEND_URL}}/api/advocate/profile/submit-for-approval` to resubmit.
5. **Admin List & Side-by-Side Review:**
   - As Admin, call `GET {{BACKEND_URL}}/api/admin/advocates/profile-changes?status=SUBMITTED`.
   - Verify advocate appears in the queue.
   - Call `GET {{BACKEND_URL}}/api/admin/advocates/{{advocate_id}}/profile-change`.
   - Verify side-by-side comparison between `current` and `requested` fields with valid Google Maps URLs.
6. **Admin Decision (Approval Flow):**
   - Call `POST {{BACKEND_URL}}/api/admin/advocates/{{advocate_id}}/profile-change/approve`.
   - Verify `200 OK`.
   - Call `GET {{BACKEND_URL}}/api/advocates/{{advocate_id}}` (public profile).
   - Verify new `experienceYears`, `videoCallPricePer15Min`, `voiceCallPricePer15Min`, and `officeAddress` are live.
   - Verify old live photo was cleaned up from Cloudinary.

---

### 8. Single Address Architecture: `officeAddress` (Retirement of `completeAddress`)

#### 8.1 Unified Single-Address Rule
Advocates on VakeelSetu have exactly **one** address across the entire platform: `officeAddress`. The legacy field `completeAddress` is officially retired.
- **Client Writes:** Any payload attempting to send `completeAddress` to `PATCH /api/advocate/profile` or `PATCH /api/admin/advocates/:advocateId/profile` is immediately rejected with:
  ```json
  {
    "success": false,
    "message": "completeAddress is no longer supported. Use officeAddress."
  }
  ```
- **API Responses:** `completeAddress` is completely omitted from all JSON responses across all endpoints (own profile `GET /api/advocate/profile`, public directory `GET /api/advocates`, public profile `GET /api/advocates/:id`, admin advocate review `GET /api/admin/advocates/:id`, saved lawyers, and liked advocates). Every endpoint returns `officeAddress`.
- **Read Fallback Until Backfill:** To ensure existing registered advocates whose address was saved under `completeAddress` never experience a blank address before the database backfill is executed, all response formatters implement a temporary non-breaking read fallback:
  ```javascript
  // TODO: remove fallback after backfill-office-address --apply
  const officeAddress = advocate.officeAddress || advocate.completeAddress || null;
  ```

#### 8.2 One-Time Backfill Script (`scripts/backfill-office-address.js`)
A standalone backfill script is provided to migrate existing advocates' address data safely:
- **Safety First:** Follows the same pattern as `scripts/backfill-booking-ids.js`. It performs zero schema drops or renames, leaving the `completeAddress` column intact in the database as a rollback safety measure.
- **Rollout Process:**
  1. **Deploy backend code** to production.
  2. **Run Dry Run:** Inspect all migration candidates without modifying database records:
     ```bash
     node scripts/backfill-office-address.js --dry-run
     ```
     Outputs the connected DB host, total candidates found, length breakdown, and candidate advocate IDs.
  3. **Run Apply Mode:** Commit the data migration atomically inside a Prisma transaction:
     ```bash
     node scripts/backfill-office-address.js --apply
     ```
  4. **Post-Migration Cleanup (Future Task):** Once verified in production, remove the read-only fallback code lines and generate a Prisma migration to drop the unused `completeAddress` database column.

#### 8.3 Postman Verification Checks
1. **Advocate Write Rejection:**
   - Send `PATCH {{BACKEND_URL}}/api/advocate/profile` with body:
     ```json
     {
       "completeAddress": "Chamber 101, High Court"
     }
     ```
   - **Expect:** `400 Bad Request` with:
     ```json
     {
       "success": false,
       "message": "completeAddress is no longer supported. Use officeAddress."
     }
     ```
2. **Response Shape Verification:**
   - Send `GET {{BACKEND_URL}}/api/advocate/profile` (or `GET {{BACKEND_URL}}/api/advocates/{{advocate_id}}`).
   - **Expect:** `200 OK`. Response contains `"officeAddress": "..."` and does **not** contain `"completeAddress"`.
3. **Admin Write Rejection:**
   - Send `PATCH {{BACKEND_URL}}/api/admin/advocates/{{advocate_id}}/profile` with body:
     ```json
     {
       "completeAddress": "Admin test address update"
     }
     ```
   - **Expect:** `400 Bad Request` with:
     ```json
     {
       "success": false,
       "message": "completeAddress is no longer supported. Use officeAddress."
     }
     ```

---

## 35. Advocate Pricing (Per 15 Min + Office Visit Duration)

### 1. Overview & Business Rules
To modernize consultation pricing and provide advocates with full autonomy over their offline schedule, the platform migrated from a per-minute model to fixed 15-minute intervals and advocate-defined office visits:

1. **Voice and Video Calls (`voiceCallPricePer15Min`, `videoCallPricePer15Min`):**
   - Entered as a flat price for a **15-minute consultation** (in INR).
   - Stored in the database as price per 15 min (`Decimal`).
   - Nullable: setting either field to `null` disables that consultation mode for bookings.
   - Validation: Must be a positive number with at most 2 decimal places, up to ₹500,000 (Razorpay order ceiling).
2. **Office Visits / In-Person Consultation (`officeVisitDurationMinutes`, `offlineVisitingFee`):**
   - Advocate defines their own in-person appointment duration in minutes (`officeVisitDurationMinutes`).
   - Must be an integer >= 15 minutes (and <= 480 minutes).
   - The corresponding fee (`offlineVisitingFee`) is charged for that full duration.
   - **Pair Rule:** `officeVisitDurationMinutes` and `offlineVisitingFee` must either both be set (numbers) or both be null. Setting one without the other returns `400 Bad Request`.
3. **Old Per-Minute Fields Removed from API:**
   - `voiceCallChargePerMinute`, `voiceChargePerMinute`, `videoCallChargePerMinute`, and `videoChargePerMinute` are retired.
   - Sending any of these fields to `PATCH /api/advocate/profile` or `PATCH /api/admin/advocates/:advocateId/profile` returns `400 Bad Request` with an explicit message pointing to the new fields (e.g. `"voiceCallChargePerMinute is no longer supported. Use voiceCallPricePer15Min."`).
   - Old per-minute fields are completely omitted from all API responses.
4. **Historical Booking Immutability:**
   - Existing bookings in `AdvocateBooking` preserve their stored `durationMinutes`, `startAt`, `endAt`, `feePaise`, `gstPaise`, `platformFeePaise`, and `totalPaise`.
   - Past bookings are never recalculated from current advocate rates.

---

### 2. Two-Phase Migration & Deployment Order

1. **Phase A (Applied):**
   - New database columns added:
     - `voiceCallPricePer15Min` (`DECIMAL(65,30)`)
     - `videoCallPricePer15Min` (`DECIMAL(65,30)`)
     - `officeVisitDurationMinutes` (`INTEGER`)
   - Data migrated inside SQL migration `20261031120000_advocate_pricing_per_15_min`:
     - `voiceCallPricePer15Min = voiceCallChargePerMinute * 15`
     - `videoCallPricePer15Min = videoCallChargePerMinute * 15`
     - `officeVisitDurationMinutes = 60` (for advocates with non-null `offlineVisitingFee`)
   - In-flight draft `pendingProfileChange` JSON blobs migrated:
     - Per-minute charges converted to per-15min prices (× 15).
   - All backend code switched exclusively to the new fields.
   - Backend and frontend deployed together.
2. **Phase B (Applied):**
   - Executed migration `20261031130000_drop_legacy_advocate_pricing_columns`:
     - `ALTER TABLE "Advocate" DROP COLUMN IF EXISTS "videoCallChargePerMinute", DROP COLUMN IF EXISTS "voiceCallChargePerMinute";`
     - `ALTER TABLE "DeletedAdvocate" DROP COLUMN IF EXISTS "videoCallChargePerMinute", DROP COLUMN IF EXISTS "voiceCallChargePerMinute";`
   - Removed deprecated column definitions from `prisma/schema.prisma` and regenerated Prisma Client.
   - Database schema fully updated and verified in sync with production.

---

### 3. Postman Verification Guide (Dummy IDs for Manual Testing)

> [!NOTE]
> Do NOT execute these requests against production advocate records with live clients. Use dummy IDs or local/staging environment tokens.

#### 1. Update Profile with New 15-Min Fields (`PATCH /api/advocate/profile`)
- **Headers:** `Authorization: Bearer {{advocate_token}}`, `Content-Type: application/json`
- **Request Body:**
```json
{
  "voiceCallPricePer15Min": 450,
  "videoCallPricePer15Min": 750,
  "offlineVisitingFee": 1500,
  "officeVisitDurationMinutes": 45
}
```
- **Expect (`200 OK`):**
  - If advocate is `APPROVED`: Changes saved into `pendingProfileChange` (draft) for admin review.
  - If advocate is `PENDING`/`REJECTED`: Changes applied immediately to live record.

#### 2. Rejection of Legacy Per-Minute Fields (`PATCH /api/advocate/profile`)
- **Headers:** `Authorization: Bearer {{advocate_token}}`, `Content-Type: application/json`
- **Request Body:**
```json
{
  "voiceCallChargePerMinute": 30
}
```
- **Expect (`400 Bad Request`):**
```json
{
  "success": false,
  "message": "voiceCallChargePerMinute is no longer supported. Use voiceCallPricePer15Min."
}
```

#### 3. Get Booking Options (`GET /api/advocates/:id/booking-options`)
- **URL:** `{{BACKEND_URL}}/api/advocates/00000000-0000-0000-0000-000000000001/booking-options`
- **Expect (`200 OK`):**
```json
{
  "success": true,
  "advocate": {
    "id": "00000000-0000-0000-0000-000000000001",
    "fullName": "Adv. Demo Lawyer",
    "profilePhotoUrl": null,
    "bookable": true,
    "modes": [
      {
        "mode": "VOICE_CALL",
        "label": "Voice Call",
        "durationMinutes": 15,
        "pricePer15Min": 450,
        "feePaise": 45000,
        "fee": 450
      },
      {
        "mode": "VIDEO_CALL",
        "label": "Video Call",
        "durationMinutes": 15,
        "pricePer15Min": 750,
        "feePaise": 75000,
        "fee": 750
      },
      {
        "mode": "IN_PERSON",
        "label": "In-Person Consultation",
        "durationMinutes": 45,
        "feePaise": 150000,
        "fee": 1500
      }
    ],
    "pricingConfig": {
      "gstPercent": 18,
      "platformFeeRupees": 25,
      "platformFeePaise": 2500
    }
  }
}
```

#### 4. Booking Quote Calculation (`POST /api/advocates/:id/booking-quote`)
- **URL:** `{{BACKEND_URL}}/api/advocates/00000000-0000-0000-0000-000000000001/booking-quote`
- **Request Body (In-Person Consultation):**
```json
{
  "mode": "IN_PERSON",
  "startAt": "2026-11-01T10:00:00.000Z"
}
```
- **Expect (`200 OK`):**
```json
{
  "success": true,
  "quote": {
    "advocateId": "00000000-0000-0000-0000-000000000001",
    "mode": "IN_PERSON",
    "durationMinutes": 45,
    "startAt": "2026-11-01T10:00:00.000Z",
    "endAt": "2026-11-01T10:45:00.000Z",
    "pricing": {
      "feePaise": 150000,
      "fee": 1500,
      "gstPercent": 18,
      "gstPaise": 27000,
      "gst": 270,
      "platformFeePaise": 2500,
      "platformFee": 25,
      "totalAmountPaise": 179500,
      "totalAmount": 1795,
      "currency": "INR"
    },
    "isAvailable": true
  }
}
```

---

## 36. Email Templates & Notifications

### 1. Architecture & Design Rules

VakeelSetu email notifications use a modern, modular template system built with email-safe HTML, inline CSS, and `<table role="presentation">` layouts matching the official brand design:
- **Header & Footer:** `#020317` (Deep space navy)
- **Logo Mark & Accents:** `#f59f0b` (Amber gold)
- **Wordmark:** "Vakeel" in white + "Setu" in `#f59f0b`
- **Buttons:** `#f59f0b` with `#020317` dark bold text
- **Light Surface Container:** Max width 600px with `#ffffff` card and `#ece6dc` outer border on `#f7f4ef` warm background
- **Client Compatibility:** `<meta name="color-scheme" content="light only" />`, responsive media queries for mobile column stacking (detail labels, buttons, and footer).

#### Core Files:
- `src/templates/emailLayout.template.js`: Master layout shell, branding constants (`BRAND`, `COLORS`), and shared rendering helpers.
- `src/templates/otpEmail.template.js`: Verification, login, and password reset OTP email templates.
- `src/templates/bookingEmail.template.js`: Advocate consultation booking confirmed (user) and new appointment (advocate) templates.
- `src/templates/advocateAccountEmail.template.js`: Advocate account and profile lifecycle email templates (profile under review, approval/rejection).
- `src/services/email.service.js`: Nodemailer singleton transporter, branded sender helper with automatic logo CID attachment, backward-compatible OTP dispatcher, and atomic booking confirmation dispatcher.
- `scripts/preview-emails.js`: CLI tool to generate visual HTML preview files with dummy data (`tmp/email-previews/*.html`).

#### Shared Helpers (`emailLayout.template.js`):
- `escapeHtml(value)`: Strictly sanitizes strings against HTML injection / XSS. All dynamic database or input values pass through this helper.
- `renderDetailRows(details)`: Formats labeled key-value detail tables. Any row whose value is empty, null, or undefined is automatically skipped.
- `renderButton({ label, url })`: Generates a centered, email-client-safe CTA button. Renders nothing (`''`) if label or URL is missing.
- `renderNote(text)`: Generates a left-bordered amber callout footnote box. Renders nothing (`''`) if text is empty.
- `renderEmailLayout({ title, preheader, bodyHtml, showSupport, tagline })`: Wraps inner body HTML inside the branded 600px responsive table shell with hidden inbox preheaders.

---

### 2. Branding Configuration & Logo

#### Environment Variables (`BRAND_*`)
Visual metadata and contact details are read dynamically at runtime via `getBrand()` in `src/templates/emailLayout.template.js`. **If any value is empty, missing, or invalid, that entire section/link is hidden automatically**—no broken tags or placeholder text will ever appear in outgoing emails.

| Variable | Description / Where It Appears | Validation Rules | Empty / Missing Behavior |
| :--- | :--- | :--- | :--- |
| `BRAND_WEBSITE_URL` | Top-right header domain link and footer "Website" link | Accepts `http://` or `https://` only | Hidden in header and footer |
| `BRAND_TERMS_URL` | Footer "Terms" link | Accepts `http://` or `https://` only | Hidden in footer |
| `BRAND_CONTACT_URL` | Footer "Contact" link | Accepts `http://` or `https://` only | Hidden in footer |
| `BRAND_SUPPORT_PHONE` | "Need help?" support callout box (`tel:` link) | Non-empty string | Suppressed from support block |
| `BRAND_SUPPORT_EMAIL` | "Need help?" support callout box (`mailto:` link) | Valid email format (`user@domain.tld`) | Suppressed from support block |
| `BRAND_ADDRESS` | Corporate office address in bottom footer left column | Non-empty string | Hidden in footer |

> [!NOTE]
> - **URL Validation:** Any value starting with anything other than `http://` or `https://` (e.g. `javascript:`) is discarded and logged once as a startup warning.
> - **Email Validation:** Malformed email addresses are discarded and logged once as a startup warning.
> - **Support Block Visibility:** The entire "Need help?" support card is hidden if both `BRAND_SUPPORT_PHONE` and `BRAND_SUPPORT_EMAIL` are empty.
> - **Colours:** Colours remain curated hardcoded constants (`COLORS` in `emailLayout.template.js`) to preserve strict visual design standards.

#### Logo Specifications & Inline CID Attachment:
- **File location:** `src/assets/email/logo.png`
- **Recommended format:** Square PNG, 108×108 px (for high-DPI retina display at 54×54 px), file size < 50 KB.
- **Delivery mechanism:** Inline CID attachment (`cid:vakeelsetu-logo`) via Nodemailer. Does not rely on external CDN hosting or base64 data URIs (which are blocked by Gmail).
- **Graceful Fallback:** If `logo.png` does not exist on disk, the system automatically falls back to the embedded amber square with the unicode scales of justice symbol `⚖` (`&#9878;`) without attaching any file. Email sending **never fails** due to a missing logo file.
- **Vercel Serverless Bundling:** Included in `vercel.json` via `"includeFiles": "{uploads/**,src/assets/**}"` under `api/index.js` to ensure static assets persist inside AWS Lambda / Vercel functions.

---

### 3. Catalog of System Emails & Triggers

| Email Type | Template Function | Trigger Point | Recipient | Key Highlights |
| :--- | :--- | :--- | :--- | :--- |
| **Registration OTP** | `otpEmailTemplate({ purpose: 'REGISTRATION' })` | `POST /api/auth/user/send-email-otp`<br/>`POST /api/auth/advocate/send-email-otp` | Client / Advocate registrant | Subject: *Your VakeelSetu verification code*<br/>Configurable expiry (`OTP_EXPIRY_MINUTES`, default 5 min). |
| **Login OTP** | `otpEmailTemplate({ purpose: 'LOGIN' })` | `POST /api/auth/user/login-email-otp`<br/>`POST /api/auth/advocate/login-email-otp` | Registered User / Advocate | Subject: *Your VakeelSetu login code* |
| **Password Reset OTP** | `otpEmailTemplate({ purpose: 'PASSWORD_RESET' })` | `POST /api/advocate/reset-password` | Registered Advocate | Subject: *Reset your VakeelSetu password*<br/>10-minute expiry. |
| **Booking Confirmed (User)** | `bookingConfirmedUserTemplate({ booking, payment })` | Post-payment confirmation in `syncPaymentFromRazorpay` | Client / User | Subject: *Booking confirmed – {Advocate}, {Date} {Time} IST*<br/>Snapshot fee breakdown, Total paid, In-person office address + Google Maps link, "View My Bookings" CTA. |
| **New Appointment (Advocate)** | `newAppointmentAdvocateTemplate({ booking })` | Post-payment confirmation in `syncPaymentFromRazorpay` | Booked Advocate | Subject: *New appointment – {Date} {Time} IST ({Mode})*<br/>Client name, phone (`tel:` link), email, net advocate consultation fee, "Open My Appointments" CTA. |
| **Consultancy Booked (User)** | `consultancyBookedUserTemplate({ consultancy, payment, userName })` | Post-payment confirmation in `syncPaymentFromRazorpay` (`purpose === 'CONSULTANCY'`) | Client / User (checkout email, fallback to account email) | Subject: *Consultancy booked – {Call \| Video Call} • {duration} min*<br/>Green status pill, Booking ID, Package, Contact phone/email, Booked on (IST), Payment ID, Amount paid, "View My Bookings" CTA. |
| **Profile under review (advocate)** | `profileUnderReviewTemplate({ advocate, submittedAt })` | `POST /api/advocate/profile/submit-for-approval` (first submission + resubmission after REJECTED; NOT for profile changes) | Submitting Advocate (registered email) | Subject: *Your VakeelSetu profile is under review*<br/>Amber "Under review" status pill, submitted date/time (IST), details table with name, monospace Bar Council ID, email, masked phone (`+91 98XXXXXX21`), and "Under review" status chip. No button, no note box, no retry cron. |

#### Delivery & Exactly-Once Rules:
1. **Atomic DB Claiming:** Each email recipient has an independent timestamp column:
   - `AdvocateBooking`: `userConfirmationEmailSentAt DateTime?`, `advocateConfirmationEmailSentAt DateTime?`
   - `ConsultancyRequest`: `confirmationEmailSentAt DateTime?`
   Sent via atomic conditional update: `prisma.<model>.updateMany({ where: { id, ...EmailSentAt: null }, data: { ...EmailSentAt: new Date() } })`. If `count === 0`, execution is skipped, completely preventing duplicate sends across concurrent webhook/verification requests.
2. **Failure Recovery:** If SMTP sending fails, the timestamp is immediately reset to `null` so background jobs can retry.
3. **Non-blocking Execution:** The primary HTTP checkout verification path awaits email delivery wrapped in an 8-second timeout (`withTimeout`). Slow SMTP connections never block payments or client responses.
4. **Reconcile Cron (48h Window):** The reconcile cron (`/api/internal/cron/payments-reconcile`) searches for:
   - `CONFIRMED` or `COMPLETED` advocate bookings created in last 48h with missing confirmation timestamps.
   - `PAID` consultancy requests created in last 48h with `confirmationEmailSentAt: null`.
   Automatically dispatches any missing confirmation emails.
5. **Missing Recipient Email:** If a booking or consultancy does not have an email on record (neither checkout email nor account email), the send is cleanly skipped and logged at `info` level without throwing.

#### Advocate Profile Under Review Email Specifications:
- **Trigger Points:**
  - Sent on **first submission** for admin verification (`approvalStatus: 'PENDING'` with `submittedForApprovalAt: null` transitioning to `submittedForApprovalAt: new Date()`).
  - Sent on **resubmission after rejection** (`approvalStatus: 'REJECTED'` transitioning back to `approvalStatus: 'PENDING'`).
  - **NOT sent on:** duplicate submit (already pending and submitted), failed submit (validation errors, incomplete profile, blocked account), draft profile changes submitted by already-`APPROVED` advocates, or admin actions.
- **Recipient:** The advocate's registered email (`advocate.email`). If no email exists on record, skipped and logged at `info` level.
- **Masked Phone Number:** Displayed as `+91 98XXXXXX21` (first 2 and last 2 digits visible, middle 6 digits masked).
- **Design Elements:** Amber "⏳ Under review" pill, dark status & submission time box (IST), key-value details table, closing reassurance copy. **No button and no footnote/note box.**
- **Error & Timeout Resilience (No Retry Cron):** Informational email dispatched with an 8-second timeout (`withTimeout`). Failures or timeouts are logged with masked recipient and error details; they never disrupt or fail the HTTP response (`200 OK`). No database timestamp or retry cron is used for this informational email.
- **Manual Testing Steps:**
  1. Register a new advocate locally via `POST /api/auth/advocate/register-session` and OTP verification.
  2. Complete the advocate profile fields (name, bar council ID, photo, about, pricing, address/city/state/pincode).
  3. Submit for verification via `POST /api/advocate/profile/submit-for-approval`.
  4. Check the local console log for `[Email Service] ADVOCATE_PROFILE_UNDER_REVIEW sent` or inspect the outgoing inbox / preview at `tmp/email-previews/profile-under-review.html`.

---

### 4. How to Add a New Branded Email

To create a new transactional email (e.g. refund receipt or cancellation notice):
1. Create or export a new template function in `src/templates/`:
   ```javascript
   import { renderEmailLayout, escapeHtml, renderDetailRows, renderButton } from './emailLayout.template.js';

   export const refundNoticeTemplate = ({ booking, refundAmount }) => {
     const subject = `Refund Processed – Booking ${booking.bookingId}`;
     const bodyHtml = `
       <h1 style="margin:14px 0 0;font-size:22px;font-weight:800;color:#14161f;">Refund Initiated</h1>
       <p style="color:#3d4b5c;">Dear ${escapeHtml(booking.userName)}, your refund has been processed.</p>
       ${renderDetailRows([
         { label: 'Booking ID', value: booking.bookingId },
         { label: 'Refund Amount', value: refundAmount, isHighlighted: true }
       ])}
       ${renderButton({ label: 'Check Status', url: 'https://vakeelsetu.com/my-bookings' })}
     `;

     return {
       subject,
       ...renderEmailLayout({ title: subject, preheader: 'Your refund has been initiated', bodyHtml })
     };
   };
   ```
2. Dispatch via `sendBrandedMail` in `src/services/email.service.js`:
   ```javascript
   const { subject, html, text, attachments } = refundNoticeTemplate({ booking, refundAmount });
   await sendBrandedMail({
     to: booking.userEmail,
     subject,
     html,
     text,
     attachments,
     emailType: 'REFUND_NOTICE'
   });
   ```

---

### 5. Visual Previewing

Generate static HTML files for visual QA across desktop and mobile email clients:
```bash
node scripts/preview-emails.js
```
The script writes standalone HTML files to `tmp/email-previews/` (git-ignored):
- `tmp/email-previews/otp-registration.html`
- `tmp/email-previews/otp-login.html`
- `tmp/email-previews/otp-reset.html`
- `tmp/email-previews/booking-user.html`
- `tmp/email-previews/booking-advocate.html`

Open any of these files in a browser to inspect typography, color contrast, and responsive layout scaling.

---

### 6. End-to-End Testing & Verification

1. **Local SMTP Setup:**
   Configure a test mailbox (e.g. Gmail App Password or Mailtrap) in your local `.env`:
   ```env
   EMAIL_HOST="smtp.gmail.com"
   EMAIL_PORT=587
   EMAIL_USER="your-email@gmail.com"
   EMAIL_PASSWORD="your-app-password"
   CLIENT_URL="http://localhost:5173"
   ```
2. **Registration OTP Verification:**
   Call `POST /api/auth/user/send-email-otp` with `{ email: "your-test@example.com" }`. Inspect the incoming email for `#020317` header, VakeelSetu wordmark, and styled OTP box.
3. **Razorpay Booking Confirmation:**
   Complete an advocate booking checkout in test mode. Verify:
   - User receives *Booking confirmed* with full fee breakdown and payment ID.
   - Advocate receives *New appointment* with client contact info and net consultation fee.
4. **Idempotency (No Duplicates):**
   Re-trigger the Razorpay webhook or `POST /api/payments/verify` with the same payment. Verify that no duplicate emails are dispatched (`updateMany` count is 0).
5. **SMTP Fault Tolerance & Cron Recovery:**
   Temporarily invalidate `EMAIL_PASSWORD`. Trigger payment verification. Confirm:
   - The booking successfully transitions to `CONFIRMED`.
   - The payment is marked `PAID`.
   - The email error is logged without failing the HTTP request.
   - Restore valid SMTP credentials and call `GET /api/internal/cron/payments-reconcile` (with `Authorization: Bearer <CRON_SECRET>`). Confirm that both missing confirmation emails are dispatched and timestamps populated.

---

## 37. Advocate Earnings & Withdrawals — Postman Guide

### 1. Overview & Business Rules

The Advocate Earnings & Withdrawal system tracks lawyer compensation via an immutable double-entry ledger, allows advocates to withdraw their consultation earnings into their bank account, and provides an administrative approval and payment pipeline.

```mermaid
stateDiagram-v2
    [*] --> REQUESTED: Advocate Submits Withdrawal Form (Funds Held)
    REQUESTED --> APPROVED: Admin Approves (payouts:manage)
    REQUESTED --> REJECTED: Admin Rejects (Reason Required, Funds Released)
    APPROVED --> PAID: Admin Transfers Manually & Enters UTR (payouts:manage)
    APPROVED --> REJECTED: Admin Rejects (Funds Released)
    PAID --> [*]
    REJECTED --> [*]
```

#### Core Financial Rules
1. **Earning = Consultation Fee Only:**
   The advocate receives strictly their consultation fee (`booking.feePaise` snapshot). GST and platform convenience fees belong to the tax authority and platform, respectively. No commission is deducted.
2. **Instant Credit on Completion:**
   The earning becomes available the moment the appointment is marked `COMPLETED`. There is no waiting or lock-in period.
3. **Double-Entry Ledger (No Stored Balance Column):**
   Available balance is dynamically computed as `SUM(amountPaise)` across all ledger entries in `AdvocateEarningLedger`.
4. **Summary Metrics:**
   - **`available`**: `SUM(amountPaise)` from the ledger. This represents currently withdrawable funds.
   - **`pending`**: Sum of fees for `CONFIRMED` appointments (paid by client, but not yet completed). Informational only.
   - **`inProcess`**: Sum of withdrawals currently in `REQUESTED` or `APPROVED` status.
   - **`withdrawn`**: Sum of withdrawals in `PAID` status.
   - **`totalEarned`**: Booking earnings minus refund reversals (`SUM(amountPaise)` where type is `BOOKING_EARNING` or `REFUND_REVERSAL`).
5. **Withdrawal Hold at Request Time:**
   When a withdrawal request is submitted, a `WITHDRAWAL_HOLD` (`-amountPaise`) entry is written to the ledger immediately, reducing `available` balance in real-time.
   - If **Rejected**: a `WITHDRAWAL_RELEASE` (`+amountPaise`) entry restores the held amount.
   - If **Paid**: no further ledger debit is required (the amount was already held).
6. **One Open Request Rule:**
   An advocate can have at most **ONE** open withdrawal request (`REQUESTED` or `APPROVED`) at any given time. Subsequent requests return `409 Conflict`.
7. **Minimum Amount:**
   `amount >= MIN_WITHDRAWAL_AMOUNT` (configured via env, default ₹500.00).
8. **Refund of Completed Booking (Negative Balance Recovery):**
   When the Main Admin executes a force refund on a `COMPLETED` booking:
   - A `REFUND_REVERSAL` (`-booking.feePaise`) entry is added in the same transaction.
   - If the advocate has already withdrawn their earnings, `available` balance will go **negative**.
   - The negative balance is automatically recovered from future booking earnings; withdrawals remain blocked until balance exceeds the minimum withdrawal amount.
9. **Bank Details Prefill & Masking:**
   - Saved into `AdvocatePayoutAccount` on withdrawal submission so the form is prefilled on subsequent requests.
   - Account numbers are **encrypted at rest** using AES-256-GCM.
   - Full account numbers are never exposed in advocate APIs or admin list responses (masked as `XXXXXX1234`). Only admins with `payouts:manage` permission can view the decrypted number on the detail page.

---

### 2. Environment Variables

Add the following to your `.env`:

```env
# Minimum withdrawal amount in Rupees (Default: 500)
MIN_WITHDRAWAL_AMOUNT=500

# 32-byte encryption key for bank account numbers at rest (Base64)
# Generate with: node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
PAYOUT_ENCRYPTION_KEY=your_base64_32_byte_key_here

# Withdrawal ID template (Default: VSW-{YYYY}{MONTH_LETTER}{RAND6})
WITHDRAWAL_ID_FORMAT="VSW-{YYYY}{MONTH_LETTER}{RAND6}"
```

> [!IMPORTANT]
> If `PAYOUT_ENCRYPTION_KEY` is missing or invalid, withdrawal and payout-account endpoints return `503 Service Unavailable` with `"Payouts are not configured."` and log an error once.

---

### 3. Endpoints Matrix

| Method | Endpoint | Auth | Permission | Description |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/advocate/earnings` | Advocate JWT | `ADVOCATE` role | Get balance summary and paginated earnings ledger |
| `GET` | `/api/advocate/payout-account` | Advocate JWT | `ADVOCATE` role | Get saved payout bank details (masked) for form prefill |
| `POST` | `/api/advocate/withdrawals` | Advocate JWT | `ADVOCATE` role | Submit a new withdrawal request |
| `GET` | `/api/advocate/withdrawals` | Advocate JWT | `ADVOCATE` role | List own withdrawal history (paginated, with status filter) |
| `GET` | `/api/advocate/withdrawals/:id` | Advocate JWT | `ADVOCATE` role | Get detail of a specific withdrawal request |
| `GET` | `/api/admin/withdrawals` | Admin / Staff JWT | `payouts:view` | List all withdrawals with status counts, search & date filters |
| `GET` | `/api/admin/withdrawals/:id` | Admin / Staff JWT | `payouts:view` | Withdrawal detail + advocate ledger history (decrypted account with `payouts:manage`) |
| `POST` | `/api/admin/withdrawals/:id/approve` | Admin / Staff JWT | `payouts:manage` | Approve a requested withdrawal (`REQUESTED` -> `APPROVED`) |
| `POST` | `/api/admin/withdrawals/:id/mark-paid` | Admin / Staff JWT | `payouts:manage` | Mark withdrawal as paid with UTR reference (`APPROVED` -> `PAID`) |
| `POST` | `/api/admin/withdrawals/:id/reject` | Admin / Staff JWT | `payouts:manage` | Reject withdrawal and release held funds back to Available balance |
| `GET` | `/api/admin/advocates/:advocateId/earnings` | Admin / Staff JWT | `payouts:view` | View any advocate's earnings summary and ledger |

---

### 4. API Requests & Responses Reference

#### 4.1 Advocate: Get Earnings Summary & Ledger
- **Endpoint:** `GET /api/advocate/earnings?page=1&limit=20`
- **Headers:** `Authorization: Bearer {{advocate_token}}`
- **Response (200 OK):**
```json
{
  "success": true,
  "summary": {
    "available": 1530.00,
    "pending": 510.00,
    "inProcess": 1000.00,
    "withdrawn": 2000.00,
    "totalEarned": 4530.00,
    "minWithdrawal": 500.00,
    "canWithdraw": true,
    "openWithdrawal": null
  },
  "ledger": [
    {
      "id": "e3b0c442-98fc-1c14-9afbf4c8996fb924",
      "type": "BOOKING_EARNING",
      "label": "Booking VLB-2026K9X7Z2 completed",
      "amount": 510.00,
      "amountPaise": 51000,
      "createdAt": "2026-11-03T10:00:00.000Z",
      "booking": {
        "bookingId": "VLB-2026K9X7Z2",
        "mode": "VIDEO_CALL",
        "scheduledAt": "2026-11-03T10:00:00.000Z",
        "userName": "Ramesh Kumar"
      }
    },
    {
      "id": "b1b2c3d4-1234-5678-9abc-def012345678",
      "type": "WITHDRAWAL_HOLD",
      "label": "Withdrawal VSW-2026KA1B2C requested",
      "amount": -1000.00,
      "amountPaise": -100000,
      "withdrawalId": "VSW-2026KA1B2C",
      "createdAt": "2026-11-03T11:00:00.000Z"
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 2,
    "totalPages": 1,
    "hasNextPage": false
  }
}
```

#### 4.2 Advocate: Get Saved Payout Account (Prefill)
- **Endpoint:** `GET /api/advocate/payout-account`
- **Headers:** `Authorization: Bearer {{advocate_token}}`
- **Response (200 OK):**
```json
{
  "success": true,
  "account": {
    "accountHolderName": "Adv. Shivam Singh",
    "accountNumberMasked": "XXXXXX1234",
    "ifsc": "ABCD0123456",
    "bankName": "State Bank of India",
    "updatedAt": "2026-11-03T12:00:00.000Z"
  }
}
```
*(Returns `"account": null` if no previous withdrawal has been submitted).*

#### 4.3 Advocate: Submit Withdrawal Request
- **Endpoint:** `POST /api/advocate/withdrawals`
- **Headers:** `Authorization: Bearer {{advocate_token}}`
- **Request Body:**
```json
{
  "amount": 1000.00,
  "accountHolderName": "Adv. Shivam Singh",
  "accountNumber": "000000001234",
  "confirmAccountNumber": "000000001234",
  "ifsc": "ABCD0123456",
  "bankName": "State Bank of India"
}
```
- **Response (200 OK):**
```json
{
  "success": true,
  "message": "Withdrawal request submitted.",
  "withdrawal": {
    "withdrawalId": "VSW-2026KA1B2C",
    "amount": 1000.00,
    "status": "REQUESTED",
    "bank": {
      "accountHolderName": "Adv. Shivam Singh",
      "accountNumberMasked": "XXXXXX1234",
      "ifsc": "ABCD0123456",
      "bankName": "State Bank of India"
    },
    "createdAt": "2026-11-03T12:05:00.000Z"
  }
}
```

#### 4.4 Admin: List Withdrawals
- **Endpoint:** `GET /api/admin/withdrawals?status=REQUESTED&page=1&limit=20`
- **Headers:** `Authorization: Bearer {{admin_token}}` (requires `payouts:view`)
- **Response (200 OK):**
```json
{
  "success": true,
  "withdrawals": [
    {
      "id": "c1c2c3c4-1234-5678-9abc-def012345678",
      "withdrawalId": "VSW-2026KA1B2C",
      "amount": 1000.00,
      "status": "REQUESTED",
      "advocate": {
        "id": "a1a2a3a4-1234-5678-9abc-def012345678",
        "name": "Shivam Singh",
        "phone": "+919876543210",
        "barCouncilId": "UP/1234/2020"
      },
      "bank": {
        "accountHolderName": "Adv. Shivam Singh",
        "accountNumberMasked": "XXXXXX1234",
        "ifsc": "ABCD0123456",
        "bankName": "State Bank of India"
      },
      "flags": {
        "bankAccountChanged": false,
        "holderNameMatches": true,
        "warning": false
      },
      "utr": null,
      "rejectionReason": null,
      "approvedAt": null,
      "approvedBy": null,
      "paidAt": null,
      "paidBy": null,
      "rejectedAt": null,
      "rejectedBy": null,
      "createdAt": "2026-11-03T12:05:00.000Z"
    }
  ],
  "counts": {
    "ALL": 15,
    "REQUESTED": 3,
    "APPROVED": 2,
    "PAID": 9,
    "REJECTED": 1
  },
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 3,
    "totalPages": 1,
    "hasNextPage": false
  }
}
```

#### 4.5 Admin: Get Withdrawal Details
- **Endpoint:** `GET /api/admin/withdrawals/:id`
- **Headers:** `Authorization: Bearer {{admin_token}}` (requires `payouts:view`)
- **Response (200 OK):**
```json
{
  "success": true,
  "withdrawal": {
    "id": "c1c2c3c4-1234-5678-9abc-def012345678",
    "withdrawalId": "VSW-2026KA1B2C",
    "amount": 1000.00,
    "status": "REQUESTED",
    "advocate": {
      "id": "a1a2a3a4-1234-5678-9abc-def012345678",
      "fullName": "Shivam Singh",
      "phone": "+919876543210",
      "barCouncilId": "UP/1234/2020",
      "email": "shivam@example.com"
    },
    "bank": {
      "accountHolderName": "Adv. Shivam Singh",
      "accountNumberMasked": "XXXXXX1234",
      "accountNumber": "000000001234",
      "ifsc": "ABCD0123456",
      "bankName": "State Bank of India"
    },
    "flags": {
      "bankAccountChanged": false,
      "holderNameMatches": true,
      "warning": false
    },
    "reviewHistory": {
      "approvedAt": null,
      "approvedBy": null,
      "paidAt": null,
      "paidBy": null,
      "utr": null,
      "rejectedAt": null,
      "rejectedBy": null,
      "rejectionReason": null
    },
    "advocateSummary": {
      "available": 530.00,
      "pending": 510.00,
      "withdrawn": 2000.00
    },
    "recentLedger": [ ... ],
    "previousWithdrawals": [ ... ],
    "createdAt": "2026-11-03T12:05:00.000Z",
    "updatedAt": "2026-11-03T12:05:00.000Z"
  }
}
```
*(Note: `bank.accountNumber` is returned unmasked ONLY if the admin token has `payouts:manage` permission; callers with only `payouts:view` receive masked values).*

#### 4.6 Admin: Approve Withdrawal
- **Endpoint:** `POST /api/admin/withdrawals/:id/approve`
- **Headers:** `Authorization: Bearer {{admin_token}}` (requires `payouts:manage`)
- **Response (200 OK):**
```json
{
  "success": true,
  "message": "Withdrawal approved.",
  "withdrawal": {
    "id": "c1c2c3c4-1234-5678-9abc-def012345678",
    "withdrawalId": "VSW-2026KA1B2C",
    "status": "APPROVED",
    "approvedAt": "2026-11-03T12:20:00.000Z",
    "approvedBy": "admin-user-id"
  }
}
```

#### 4.7 Admin: Mark Paid with UTR
- **Endpoint:** `POST /api/admin/withdrawals/:id/mark-paid`
- **Headers:** `Authorization: Bearer {{admin_token}}` (requires `payouts:manage`)
- **Request Body:**
```json
{
  "utr": "UTR123456789012",
  "paidAt": "2026-11-03T12:30:00.000Z"
}
```
- **Response (200 OK):**
```json
{
  "success": true,
  "message": "Withdrawal marked as PAID.",
  "withdrawal": {
    "id": "c1c2c3c4-1234-5678-9abc-def012345678",
    "withdrawalId": "VSW-2026KA1B2C",
    "status": "PAID",
    "utr": "UTR123456789012",
    "paidAt": "2026-11-03T12:30:00.000Z",
    "paidBy": "admin-user-id"
  }
}
```

#### 4.8 Admin: Reject Withdrawal
- **Endpoint:** `POST /api/admin/withdrawals/:id/reject`
- **Headers:** `Authorization: Bearer {{admin_token}}` (requires `payouts:manage`)
- **Request Body:**
```json
{
  "reason": "IFSC code does not match branch address"
}
```
- **Response (200 OK):**
```json
{
  "success": true,
  "message": "Withdrawal rejected and held funds released.",
  "withdrawal": {
    "id": "c1c2c3c4-1234-5678-9abc-def012345678",
    "withdrawalId": "VSW-2026KA1B2C",
    "status": "REJECTED",
    "rejectionReason": "IFSC code does not match branch address",
    "rejectedAt": "2026-11-03T12:35:00.000Z",
    "rejectedBy": "admin-user-id"
  }
}
```

---

### 5. Error Codes & Troubleshooting

| Status Code | Message / Cause | Resolution |
| :--- | :--- | :--- |
| `400 Bad Request` | `Withdrawal amount must be at least ₹500.` | Enter an amount greater than or equal to `MIN_WITHDRAWAL_AMOUNT`. |
| `400 Bad Request` | `Amount exceeds your available balance.` | Request an amount less than or equal to `summary.available`. |
| `400 Bad Request` | `Account numbers do not match.` | Ensure `accountNumber` equals `confirmAccountNumber`. |
| `400 Bad Request` | `Invalid IFSC code format (e.g. HDFC0001234).` | Verify the 11-character alphanumeric IFSC code format. |
| `401 Unauthorized` | `Authentication required. Please login.` | Provide a valid `Authorization: Bearer <token>` header. |
| `403 Forbidden` | `Access forbidden. Insufficient permissions.` | User lacks `payouts:view` or `payouts:manage` RBAC permission. |
| `404 Not Found` | `Withdrawal request not found.` | Verify the withdrawal ID exists and belongs to the authenticated advocate. |
| `409 Conflict` | `You already have a withdrawal in process.` | Only one active request is allowed; wait until existing request is `PAID` or `REJECTED`. |
| `409 Conflict` | `This withdrawal is already APPROVED.` (or `PAID`/`REJECTED`) | State transition is invalid for the withdrawal's current status. |
| `503 Service Unavailable` | `Payouts are not configured.` | Configure a valid 32-byte base64 `PAYOUT_ENCRYPTION_KEY` in `.env`. |

---

### 6. End-to-End Postman Verification Flow

1. **Advocate Login & Balance Check:**
   - Log in as an advocate with a `COMPLETED` booking.
   - Call `GET /api/advocate/earnings`. Confirm `summary.available` equals the booking's consultation fee.
2. **Initial Payout Account Prefill Check:**
   - Call `GET /api/advocate/payout-account`. Verify it returns `account: null` on first use.
3. **Submit Withdrawal Request:**
   - Call `POST /api/advocate/withdrawals` with amount = ₹1000.00.
   - Confirm response returns `status: "REQUESTED"` with masked bank details.
   - Re-check `GET /api/advocate/earnings`: confirm `available` has decreased by ₹1000.00 and `inProcess` increased by ₹1000.00.
4. **Duplicate Request Prevention (409):**
   - Call `POST /api/advocate/withdrawals` again while first request is active. Confirm `409 Conflict: You already have a withdrawal in process.`
5. **Admin List & Detail Review:**
   - Log in as Admin. Call `GET /api/admin/withdrawals`. Confirm the withdrawal appears in `counts.REQUESTED`.
   - Call `GET /api/admin/withdrawals/:id`. Confirm that with `payouts:manage`, the full unmasked account number is returned.
6. **Approval & Payment Transition:**
   - Call `POST /api/admin/withdrawals/:id/approve`. Status transitions to `APPROVED`.
   - Call `POST /api/admin/withdrawals/:id/mark-paid` with `utr: "UTR987654321012"`.
   - As advocate, call `GET /api/advocate/withdrawals/:id`: verify `status: "PAID"` and `utr: "UTR987654321012"`.
7. **Rejection & Fund Release Flow:**
   - Submit a new withdrawal request for ₹500.00.
   - As admin, call `POST /api/admin/withdrawals/:id/reject` with `{ "reason": "Incorrect bank branch" }`.
   - As advocate, call `GET /api/advocate/earnings`: confirm the held ₹500.00 has been restored to `available`.
8. **Prefill Verification:**
   - Call `GET /api/advocate/payout-account`: confirm the masked account number and bank info are returned for prefill.
9. **Boundary & Validation Checks:**
   - Submit amount < ₹500.00 -> `400 Bad Request`.
   - Submit amount > `available` -> `400 Bad Request`.

---

### 7. Historical Earnings Backfill Procedure

To credit earnings for bookings completed prior to this migration:

```bash
# 1. Execute DB migration
npx prisma migrate deploy

# 2. Deploy the backend code update

# 3. Perform a dry-run check (Prints candidates and totals, zero DB writes)
node scripts/backfill-advocate-earnings.js --dry-run

# 4. Apply backfill to database (Executed by Administrator)
node scripts/backfill-advocate-earnings.js --apply
```

---

## 38. Advocate Search by Pincode (Expanding Radius) — Postman Guide

### 1. How It Works
When a client searches advocates using a 6-digit Indian `pincode` (`GET /api/advocates?pincode=201301`):
1. **Pincode Resolution:** The search pincode is resolved to coordinates via `getPincodeLocation` (DB cache hit $\rightarrow$ Google Geocoding API if missed $\rightarrow$ stale cache $\rightarrow$ static metro map $\rightarrow$ user/advocate DB coordinates fallback).
2. **Advocate Location Priority:** Each advocate in the candidate set is located using:
   - Priority 1: `officeLatitude` / `officeLongitude` (office coordinates)
   - Priority 2: `latitude` / `longitude` (direct coordinates)
   - Priority 3: `pincode` via **cache-only batch lookup** (no Google calls per advocate during searches, ensuring sub-10ms response times)
   - Priority 4: `UNKNOWN_DISTANCE` if none exist.
3. **Expanding Radius Tiers:** Every advocate is categorized into an outward expanding radius tier:

| Tier | `distanceTier` | `distanceLabel` | Criteria |
|:---:|:---|:---|:---|
| 1 | `SAME_PINCODE` | Same pincode | Advocate's pincode matches search pincode (distance may be null if coords missing) |
| 2 | `WITHIN_5_KM` | Within 5 km | Distance $\le 5.00$ km |
| 3 | `WITHIN_10_KM` | Within 10 km | $5.00 < \text{Distance} \le 10.00$ km |
| 4 | `WITHIN_25_KM` | Within 25 km | $10.00 < \text{Distance} \le 25.00$ km |
| 5 | `WITHIN_50_KM` | Within 50 km | $25.00 < \text{Distance} \le 50.00$ km |
| 6 | `WITHIN_100_KM` | Within 100 km | $50.00 < \text{Distance} \le 100.00$ km |
| 7 | `BEYOND_100_KM` | More than 100 km away | $\text{Distance} > 100.00$ km |
| 8 | `UNKNOWN_DISTANCE` | Distance not available | Advocate has no resolvable location |

4. **Result Ordering:**
   - **Default search (no explicit sort):** Sorted by `distanceTier` priority (1 through 8), then by `distance` ascending (nearest first within tier), with `averageRating` descending then `id` ascending as deterministic tie-breakers.
   - **Explicit sort (`sort=rating|experience|casesHandled`):** The explicit sort orders the results across the whole filtered set, with `distance`, `distanceTier`, and `distanceLabel` calculated and returned on every item.
   - **All advocates returned:** No advocates are hidden or filtered out by distance; far away and unknown-distance advocates are appended at the end.
5. **Stable Pagination:** Applied in memory after sorting the filtered set, guaranteeing that navigating to page 2 seamlessly continues the list with zero duplicates.

---

### 2. Environment Variables & Google Cloud Security Checklist

#### Environment Configuration (`.env`)
```env
# Google Maps Geocoding API (Server-side ONLY)
GOOGLE_MAPS_API_KEY=AIzaSy...
PINCODE_CACHE_TTL_DAYS=30
```

#### Google Cloud Security Checklist
- [x] **Enable ONLY Geocoding API:** In the Google Cloud Console, enable only the "Geocoding API". Disable all other APIs (Maps JavaScript API, Places API, Directions API).
- [x] **API Key Restrictions:** Restrict the key to API restriction: `Geocoding API`. Set Application restriction to `IP addresses` (the server's outbound elastic IPs) or `None` if running serverless, but **never HTTP referrers**.
- [x] **Server-Side Only:** This API key must **never** be shared with frontend applications (React/mobile apps), committed to version control, or exposed in client bundles.
- [x] **Set Budget Alert & Daily Quota:** In Google Cloud Billing, configure a monthly budget alert (e.g., $10) and set a daily request cap in Geocoding API Quotas (e.g., 1,000 requests/day) to prevent unexpected overages.

---

### 3. Caching Architecture & Pre-Warming

#### Caching Table: `PincodeLocation`
- Caches coordinates and formatted addresses locally in PostgreSQL.
- **30-Day TTL:** Google's terms permit temporary caching for up to 30 days (`PINCODE_CACHE_TTL_DAYS=30`). Stale records older than 30 days serve as fallbacks if Google is temporarily unreachable.
- **Negative Caching (7 Days):** Non-existent or invalid pincodes returning `ZERO_RESULTS` are cached with `status: "NOT_FOUND"` for 7 days to shield against repeated lookups.
- **In-Flight Deduplication:** Concurrent requests for the same pincode share a single in-memory promise, preventing duplicate API requests.

#### Cache Pre-Warming Script (`scripts/warm-pincode-cache.js`)
```bash
# 1. Dry run (Read-only check; prints candidates without calling Google)
node scripts/warm-pincode-cache.js --dry-run

# 2. Apply geocoding (Executed by Admin to pre-warm advocate pincodes)
node scripts/warm-pincode-cache.js --apply --limit=500
```
> [!TIP]
> **Recommended Production Schedule:** Run `node scripts/warm-pincode-cache.js --apply` once a month via an automated cron job or CI scheduled task to maintain a warm cache within the 30-day Google terms window.

---

### 4. Sample Requests & Responses

#### A. Search Advocates by Valid Pincode
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/advocates?pincode=201301&page=1&limit=2`
- **Response (`200 OK`):**
```json
{
  "success": true,
  "location": {
    "pincode": "201301",
    "resolved": true,
    "source": "CACHE"
  },
  "areaSummary": {
    "SAME_PINCODE": 1,
    "WITHIN_5_KM": 2,
    "WITHIN_10_KM": 4,
    "WITHIN_25_KM": 12,
    "WITHIN_50_KM": 18,
    "WITHIN_100_KM": 2,
    "BEYOND_100_KM": 16,
    "UNKNOWN_DISTANCE": 2
  },
  "advocates": [
    {
      "id": "673f8e5b-c2e3-4d7a-8b89-b1d8f7a6e111",
      "fullName": "Adv. Rajesh Sharma",
      "profilePhotoUrl": "https://res.cloudinary.com/.../profile.jpg",
      "experienceYears": 14,
      "casesHandled": 120,
      "practiceAreas": ["Civil", "Corporate"],
      "topCourtPractised": "Delhi High Court",
      "bestPracticeArea": "Civil",
      "courtPractice": ["Delhi High Court"],
      "languagesSpoken": ["English", "Hindi"],
      "state": "Uttar Pradesh",
      "city": "Noida",
      "voiceCallPricePer15Min": 500,
      "videoCallPricePer15Min": 800,
      "offlineVisitingFee": 1500,
      "officeVisitDurationMinutes": 30,
      "averageRating": 4.8,
      "totalReviews": 24,
      "officeAddress": "Sector 18, Noida",
      "distance": 0,
      "distanceTier": "SAME_PINCODE",
      "distanceLabel": "Same pincode",
      "likeCount": 15,
      "isSaved": false,
      "isLiked": false,
      "isOnline": true,
      "lastSeenAt": "2026-11-04T06:30:00.000Z",
      "callAvailability": true,
      "pricing": {
        "voice": { "available": true, "pricePer15Min": 500 },
        "video": { "available": true, "pricePer15Min": 800 },
        "offline": { "available": true, "fee": 1500, "durationMinutes": 30 }
      }
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 2,
    "total": 57,
    "totalPages": 29
  }
}
```

#### B. Invalid / Non-Existent Pincode (`000000` or `999999`)
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/advocates?pincode=000000`
- **Response (`400 Bad Request`):**
```json
{
  "success": false,
  "message": "We couldn't find this pincode. Please check and try again."
}
```

#### C. Graceful Fallback When Geocoding Service Is Unavailable
- **Method:** `GET`
- **URL:** `{{baseUrl}}/api/advocates?pincode=560001` (when Google is offline and no fallback available)
- **Response (`200 OK`):**
```json
{
  "success": true,
  "location": {
    "pincode": "560001",
    "resolved": false,
    "source": null
  },
  "areaSummary": {
    "SAME_PINCODE": 0,
    "WITHIN_5_KM": 0,
    "WITHIN_10_KM": 0,
    "WITHIN_25_KM": 0,
    "WITHIN_50_KM": 0,
    "WITHIN_100_KM": 0,
    "BEYOND_100_KM": 0,
    "UNKNOWN_DISTANCE": 57
  },
  "advocates": [ ... advocates in default database order with distance: null, distanceTier: "UNKNOWN_DISTANCE", distanceLabel: "Distance not available" ... ],
  "pagination": {
    "page": 1,
    "limit": 12,
    "total": 57,
    "totalPages": 5
  }
}
```

---

### 5. Postman Verification Test Plan

1. **Exact Pincode Match (`SAME_PINCODE` first):**
   - Call `GET /api/advocates?pincode=110001`.
   - Verify advocates with `pincode = "110001"` appear first with `distanceTier: "SAME_PINCODE"` and `distanceLabel: "Same pincode"`.
2. **Expanding Radius Verification:**
   - Call `GET /api/advocates?pincode=201301` (Noida).
   - Verify advocates transition smoothly from `SAME_PINCODE` $\rightarrow$ `WITHIN_5_KM` $\rightarrow$ `WITHIN_10_KM` $\rightarrow$ `WITHIN_25_KM` etc.
3. **Far Away Advocates Retained:**
   - Call `GET /api/advocates?pincode=201301&page=5&limit=12`.
   - Verify advocates located in Bengaluru, Mumbai, or Kochi appear in tier `BEYOND_100_KM` ("More than 100 km away") rather than being filtered out.
4. **Pagination Consistency (Page 1 vs Page 2):**
   - Request `GET /api/advocates?pincode=201301&page=1&limit=10`. Record the list of 10 advocate IDs.
   - Request `GET /api/advocates?pincode=201301&page=2&limit=10`.
   - Verify that Page 2 contains 0 IDs from Page 1 and strictly continues the tier and distance sequence.
5. **Explicit Sort Overriding Distance Tier:**
   - Call `GET /api/advocates?pincode=201301&sort=rating`.
   - Verify that advocate items are sorted strictly by `averageRating` descending across all tiers, while each advocate still returns their computed `distance`, `distanceTier`, and `distanceLabel`.
6. **Invalid Pincode Rejection:**
   - Call `GET /api/advocates?pincode=000000` $\rightarrow$ Verify HTTP `400 Bad Request`.
   - Call `GET /api/advocates?pincode=999999` $\rightarrow$ Verify HTTP `400 Bad Request` (`ZERO_RESULTS` negative cache).
7. **Cache Hit Verification:**
   - Repeat `GET /api/advocates?pincode=201301`.
   - Verify in response that `location.source === "CACHE"` and server logs show `source=CACHE` with duration $< 5$ms.

---

## 39. Advocate Qualification Test — Postman Guide

### 1. Business Rules & Architecture Overview
1. **When Test Link Is Sent:**
   - When an advocate submits their profile for approval via `POST /api/advocate/profile/submit-for-approval` (first time or re-submission after rejection) and has not yet passed the test (`testPassedAt` is null), a qualification test link is emailed.
   - The submit response returns a `test` object instructing the frontend to show the verification popup: *"Your profile has been submitted for approval. Before that, you need to complete a test. The link has been sent to your email."*
2. **Validity:** The test link is valid for **72 hours** from dispatch.
3. **Login / Verification:** The public link page requires **Bar Council ID + registered phone number**.
   - Input normalization: trimmed, case-insensitive Bar Council ID, last 10 digits for phone.
   - Token SHA-256 hash lookup protects against credential enumeration.
4. **The Test:**
   - **20 questions** selected randomly from active, non-deleted question bank items.
   - Question sequence **and option sequences (A..D)** are shuffled per attempt and permanently stored in snapshot format.
   - **20 minutes total**, enforced server-side.
   - Correct answers are **never** returned to the client.
5. **Result & Scoring:**
   - $\ge 15$ correct: Test passed. Sets `advocate.testPassedAt = now`.
   - $< 15$ correct: Test failed. Advocate receives a *"Request reschedule"* button.
   - Unanswered questions strictly count as wrong.
6. **Reschedule:**
   - Advocate clicks "Request reschedule" after failure or upon visiting an expired link.
   - Page displays *"Your test will be rescheduled within 2 hours."*
   - A new link is automatically dispatched by the background cron **1 hour later** (`sendAt = now + 60 min`).
   - Unlimited test attempts allowed until passed.
7. **Passing Exemption:** Once `testPassedAt` is set, an advocate never has to test again (even after profile updates or admin rejection and resubmission).
8. **Admin Discretion:** Admin sees attempt history and correct/wrong scores on advocate profiles. Admin approval is **never blocked** by test status.
9. **Pre-deploy Advocates:** Advocates approved or already pending before this deployment are marked with `test.status: "NOT_REQUIRED"`.

---

### 2. Flow Diagram
```
                     Advocate Profile Submission (submitForApproval)
                                         |
                       +-----------------+-----------------+
                       |                                   |
              testPassedAt set?                  testPassedAt is null
                       |                                   |
               test: { required: false }           Active SENT link exists?
                                                     |              |
                                                    Yes             No
                                                     |              |
                                             test: { link... }   SCHEDULED invite exists?
                                                                   |           |
                                                                  Yes          No
                                                                   |           |
                                                         test: { sched... }  Create INITIAL invite
                                                                               |
                                                                       Send email (8s timeout)
                                                                       Success -> SENT (72h expiry)
                                                                       Failure -> SCHEDULED (Cron retries)
```

---

### 3. Environment Variables
Add to `.env`:
```env
# Advocate Qualification Test
FRONTEND_ADVOCATE_TEST_PATH="/advocate-test"
ADVOCATE_TEST_QUESTION_COUNT=20
ADVOCATE_TEST_PASS_MARK=15
ADVOCATE_TEST_DURATION_MINUTES=20
ADVOCATE_TEST_LINK_VALID_HOURS=72
ADVOCATE_TEST_RESCHEDULE_DELAY_MINUTES=60
ADVOCATE_TEST_SHEET_BCC= # comma-separated; optional (applies only to test response sheet)
```

---

### 4. Background Cron Reconciliation
The 15-minute reconciliation cron (`GET /api/internal/cron/payments-reconcile`) executes 4 automated steps:
1. **Send Due Invites:** Finds invites with `status = "SCHEDULED" AND sendAt <= now`. Generates fresh 32-byte base64url token, computes SHA-256 hash, dispatches email, and transitions to `status = "SENT", sentAt = now, expiresAt = now + 72h`.
2. **Expire Stale Links:** Finds invites with `status = "SENT" AND expiresAt < now AND attempt is null` and sets `status = "EXPIRED"`.
3. **Auto-finalize Abandoned Attempts:** Finds attempts with `submittedAt is null AND deadlineAt < (now - 60s grace)`. Automatically scores with saved answers, marks `autoSubmitted = true`, and finalizes the attempt. Triggers test response sheet email immediately.
4. **Retry Unsent Test Response Sheets:** Finds finalized attempts from the last 48 hours with `responseSheetEmailSentAt = null` and retries sending their test response sheet email.

---

### 5. API Endpoint Specifications

#### 5.1 Advocate Test Login
`POST /api/advocate-test/login`
- **Rate Limit:** 5 failed attempts per 15 min per token + IP ($\rightarrow$ HTTP 429).
- **Request:**
```json
{
  "token": "4f9d2c8e1a7b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d",
  "barCouncilId": "D/1234/2020",
  "phone": "9876543210"
}
```
- **Responses:**
  - **Ready to start (HTTP 200):**
    ```json
    {
      "success": true,
      "status": "READY",
      "testSession": "eyJhbGciOi...",
      "rules": {
        "questions": 20,
        "minutes": 20,
        "passMark": 15
      }
    }
    ```
  - **Attempt in progress (HTTP 200):**
    ```json
    {
      "success": true,
      "status": "IN_PROGRESS",
      "testSession": "eyJhbGciOi...",
      "attemptId": "c3e98b0a-..."
    }
    ```
  - **Attempt completed (HTTP 200):**
    ```json
    {
      "success": true,
      "status": "COMPLETED",
      "result": { "correct": 13, "wrong": 7, "total": 20, "passed": false },
      "canRequestReschedule": true
    }
    ```
  - **Already Passed (HTTP 200):**
    ```json
    {
      "success": true,
      "status": "ALREADY_PASSED",
      "passedAt": "2026-11-16T15:00:00.000Z"
    }
    ```
  - **Link Expired (HTTP 410):**
    ```json
    {
      "success": false,
      "code": "LINK_EXPIRED",
      "message": "This test link has expired. Please request a reschedule.",
      "canRequestReschedule": true
    }
    ```

#### 5.2 Start Test
`POST /api/advocate-test/start`
- **Headers:** `Authorization: Bearer <testSession>`
- **Response (HTTP 200):**
```json
{
  "success": true,
  "attemptId": "c3e98b0a-6d3f-4e9b-b6c8-123456789abc",
  "serverNow": "2026-11-16T15:30:00.000Z",
  "deadlineAt": "2026-11-16T15:50:00.000Z",
  "questions": [
    {
      "index": 0,
      "question": "Under which section of CrPC is anticipatory bail granted?",
      "options": [
        { "key": "A", "text": "Section 437" },
        { "key": "B", "text": "Section 438" },
        { "key": "C", "text": "Section 439" },
        { "key": "D", "text": "Section 482" }
      ]
    }
  ],
  "savedAnswers": []
}
```

#### 5.3 Autosave Answers
`PUT /api/advocate-test/answers`
- **Headers:** `Authorization: Bearer <testSession>`
- **Request:**
```json
{
  "answers": [
    { "index": 0, "selected": "B" },
    { "index": 1, "selected": null }
  ]
}
```
- **Response (HTTP 200):**
```json
{
  "success": true,
  "savedAt": "2026-11-16T15:35:10.000Z"
}
```

#### 5.4 Submit Test
`POST /api/advocate-test/submit`
- **Headers:** `Authorization: Bearer <testSession>`
- **Request:**
```json
{
  "answers": [
    { "index": 0, "selected": "B" }
  ]
}
```
- **Response (Passed - HTTP 200):**
```json
{
  "success": true,
  "correct": 16,
  "wrong": 4,
  "total": 20,
  "passed": true,
  "message": "You have passed the test.",
  "canRequestReschedule": false,
  "responseSheetEmailed": true
}
```
- **Response (Failed - HTTP 200):**
```json
{
  "success": true,
  "correct": 13,
  "wrong": 7,
  "total": 20,
  "passed": false,
  "message": "Test completed.",
  "canRequestReschedule": true,
  "responseSheetEmailed": true
}
```

#### 5.5 Request Reschedule
`POST /api/advocate-test/request-reschedule`
- **Authentication:** `Authorization: Bearer <testSession>` OR Body: `{ "token": "...", "barCouncilId": "...", "phone": "..." }`
- **Response (HTTP 200):**
```json
{
  "success": true,
  "scheduled": true,
  "message": "Your test will be rescheduled within 2 hours."
}
```

#### 5.6 Admin Question Bank CRUD (`tests:manage`)
- **List Questions:** `GET /api/admin/test-questions?status=active&search=bail&page=1&limit=20`
  ```json
  {
    "success": true,
    "data": [
      {
        "id": "q1",
        "question": "Under which section of CrPC is anticipatory bail granted?",
        "options": ["Section 437", "Section 438", "Section 439", "Section 482"],
        "correctOption": 1,
        "isActive": true
      }
    ],
    "counts": { "active": 25, "inactive": 2 },
    "minimumRequired": 20,
    "pagination": { "page": 1, "limit": 20, "total": 27, "totalPages": 2 }
  }
  ```
- **Create Question:** `POST /api/admin/test-questions`
  ```json
  {
    "question": "What is the maximum term of imprisonment under Section 420 IPC?",
    "options": ["3 years", "5 years", "7 years", "10 years"],
    "correctOption": 2,
    "isActive": true
  }
  ```
- **Update Question:** `PATCH /api/admin/test-questions/:id`
  ```json
  {
    "question": "Updated question text",
    "isActive": false
  }
  ```
- **Soft Delete Question:** `DELETE /api/admin/test-questions/:id`
  ```json
  {
    "success": true,
    "message": "Question deleted successfully.",
    "warning": "Fewer than 20 active questions — tests can't start."
  }
  ```

#### 5.7 Admin Advocate Test History
`GET /api/admin/advocates/:advocateId/test-attempts`
```json
{
  "success": true,
  "data": [
    {
      "id": "att-uuid-1",
      "inviteId": "inv-uuid-1",
      "startedAt": "2026-11-16T15:30:00.000Z",
      "deadlineAt": "2026-11-16T15:50:00.000Z",
      "submittedAt": "2026-11-16T15:45:00.000Z",
      "autoSubmitted": false,
      "totalQuestions": 20,
      "correctCount": 16,
      "wrongCount": 4,
      "passed": true
    }
  ]
}
```

---

### 6. Error Reference Table

| Status Code | Code / Error | Meaning / Scenario |
|---|---|---|
| **401** | `INVALID_CREDENTIALS` | Token mismatch or phone/Bar Council ID does not match invite record. |
| **410** | `LINK_EXPIRED` | Test invite token has expired (past 72 hours) and has not been attempted. Includes `canRequestReschedule: true`. |
| **429** | `TOO_MANY_ATTEMPTS` | Exceeded 5 failed login attempts per 15 minutes per token + IP. |
| **503** | `TEST_UNAVAILABLE` | Question bank has fewer than 20 active, non-deleted questions available. |
| **409** | `ALREADY_PASSED` | Advocate has already passed test (`testPassedAt` set); cannot restart or reschedule. |
| **400** | `ZodError / BAD_REQUEST` | Validation error (e.g. invalid question format, duplicate options). |
| **403** | `FORBIDDEN` | Missing required RBAC permissions (`tests:manage`). |

---

### 7. Step-by-Step Postman Testing Flow

1. **Admin Populates Question Bank:**
   - Seed the bank with `node scripts/seed-test-questions.js --dry-run`, then `--apply`.
   - Alternatively, log in as Admin or Staff with `tests:manage` permission and call `POST /api/admin/test-questions` $\ge 20$ times with diverse questions and 4 distinct options each.
   - Verify `GET /api/admin/test-questions` shows `counts.active >= 20`.
2. **Advocate Submits Profile for Approval:**
   - Log in as an advocate with a complete profile.
   - Call `POST /api/advocate/profile/submit-for-approval`.
   - Verify response has `success: true` and includes `test.required: true`, `test.emailSentTo: "ad***@gmail.com"`, and `test.expiresAt`.
   - Inspect email inbox / SMTP stub to retrieve the generated test link: `http://localhost:5173/advocate-test?token=...`.
3. **Test Login with Wrong Phone / Credentials:**
   - Call `POST /api/advocate-test/login` with the plain token and an incorrect phone number.
   - Verify HTTP `401 Unauthorized` with `{ code: "INVALID_CREDENTIALS", message: "The details don't match this test link." }`.
4. **Test Login & Start Examination:**
   - Call `POST /api/advocate-test/login` with correct Bar Council ID and registered phone.
   - Verify HTTP `200 OK` with `status: "READY"` and receive `testSession` JWT.
   - Call `POST /api/advocate-test/start` using `Authorization: Bearer <testSession>`.
   - Verify 20 questions are returned with options `A, B, C, D` and that **no correct answers** are leaked.
5. **Autosave & Submit with Pass Result:**
   - Call `PUT /api/advocate-test/answers` with partial answers.
   - Call `POST /api/advocate-test/submit` with 16 or more correct selections.
   - Verify HTTP `200 OK` with `passed: true`, `correct: 16`, `wrong: 4`.
6. **Failed Attempt & Reschedule Request:**
   - Submit an attempt with $< 15$ correct selections.
   - Verify response returns `passed: false` and `canRequestReschedule: true`.
   - Call `POST /api/advocate-test/request-reschedule` $\rightarrow$ returns `{ success: true, message: "Your test will be rescheduled within 2 hours." }`.
   - Trigger the reconcile cron (`GET /api/internal/cron/payments-reconcile`) after `sendAt` $\rightarrow$ verifies new rescheduled link is emailed.
7. **Expired Link Reschedule:**
   - Access an expired test link $\rightarrow$ receive HTTP `410 LINK_EXPIRED`.
   - Call `POST /api/advocate-test/request-reschedule` with `{ token, barCouncilId, phone }`.
   - Verify new invite is scheduled.
8. **Admin Detail & Non-Blocking Approval Verification:**
   - Call `GET /api/admin/advocates/:advocateId`.
   - Verify `test` object reflects latest score, best score, and attempt counts.
   - Call `PATCH /api/admin/advocates/:advocateId/approve`.
   - Verify profile approval succeeds regardless of whether advocate passed or failed.

---

### 8. Test Response Sheet Email

#### 8.1 When It Is Sent
An email containing the comprehensive **Test Response Sheet** is dispatched immediately after **every** test attempt is finalized:
- **Manual Submit (`POST /api/advocate-test/submit`):** Awaited with an 8-second timeout right after the transaction commits. The submit response returns `responseSheetEmailed: true` (or `false` if email dispatch failed or timed out). The submit operation never fails due to email issues.
- **Late Submit / Timer Expiry (`PUT /api/advocate-test/answers`):** Auto-finalizes and dispatches the response sheet email asynchronously.
- **Cron Auto-Finalize (`GET /api/internal/cron/payments-reconcile` step 3):** Finalizes abandoned attempts past deadline + grace and dispatches the response sheet email immediately.
- Pass or fail, an email is always triggered.

#### 8.2 Email Contents (Matching Reference Design)
1. **Result Pill:** `✓ Test passed` (green badge) or `✗ Test not passed` (red badge).
2. **Heading & Greeting:** "Your test response sheet", addressed to `Dear Adv. {name},`.
3. **Score Dark Box:** Summary of `Correct`, `Wrong`, and `Total` questions.
4. **Details Table:**
   - **Name:** Advocate full name.
   - **Bar Council ID:** Monospace font.
   - **Test date & time:** Attempt started date and time in IST.
   - **Attempt:** Attempt sequence number (`Attempt 1`, `Attempt 2`, etc.) among the advocate's finalized attempts.
   - **Time taken:** Time elapsed (`submittedAt − startedAt`), capped at test duration (formatted e.g. `14 min 32 sec`).
   - **Submitted:** `By you` or `Automatically (time over)`.
   - **Result:** `Passed` (green chip) or `Not passed` (red chip).
5. **Question Breakdown Sections:**
   - **Wrong / not answered (N):** Every incorrect or unanswered question from the attempt's snapshot, showing:
     - `Q{n}. {question}`
     - Badge: `✗ Wrong` or `Not answered`
     - `Your answer`: User's selected option text (red) or `Not answered`
     - `Correct answer`: Correct option text (green)
   - **Correct (N):** Every correct question showing question text, `✓ Correct` badge, and user's answer (green).
   - **Snapshot Isolation:** Questions, options, and correct indexes are rendered strictly from `attempt.questions` and `attempt.answers` snapshot, never from current question bank records.
6. **Closing Line:**
   - Pass: *"Our team will now review your profile. We will email you once it is approved."*
   - Fail: *"You can request a new test from the test page using **Request reschedule**."*
7. **Brand Shell & Footer:** Wrapped in standard VakeelSetu email layout with CID logo attachment, support block, and terms/privacy footer links. Plain-text alternative included.

#### 8.3 BCC Configuration
- Set `ADVOCATE_TEST_SHEET_BCC` in `.env` to a comma-separated list of recipient emails (e.g., `audit@vakeelsetu.com, records@vakeelsetu.com`).
- Each address is trimmed and format-validated. Invalid addresses are ignored with a single warning log.
- Empty or undefined env variable sends without BCC.
- BCC applies **exclusively** to this test response sheet email, never to OTPs, booking confirmations, or test link dispatches.

#### 8.4 Exactly-Once Delivery & Cron Retry
- **Atomic Claim:** Before sending, the backend updates `AdvocateTestAttempt` with `responseSheetEmailSentAt = now()` where `responseSheetEmailSentAt IS NULL`. If 0 rows updated, sending is skipped to prevent duplicate emails.
- **Error Rollback:** If SMTP delivery times out or errors, `responseSheetEmailSentAt` is reset back to `null`.
- **Cron Retry:** Step 4 of the reconciliation cron (`GET /api/internal/cron/payments-reconcile`) scans for finalized attempts from the last 48 hours where `responseSheetEmailSentAt IS NULL` and retries delivery.

#### 8.5 Manual Testing Steps
1. **Preview Templates:**
   Run `node scripts/preview-emails.js` and open `tmp/email-previews/test-sheet-pass.html` and `test-sheet-fail.html` in a browser to inspect visual fidelity against the demo design.
2. **Complete Test Attempt:**
   Take a test attempt via `POST /api/advocate-test/submit`. Verify response returns HTTP 200 with `responseSheetEmailed: true`.
3. **Double Submit Idempotency:**
   Submit the same attempt again. Verify `responseSheetEmailed: true` is returned and no duplicate email is dispatched.
4. **Verify BCC Logging:**
   Configure `ADVOCATE_TEST_SHEET_BCC="test-bcc@example.com"`. Verify server logs show `ADVOCATE_TEST_RESPONSE_SHEET sent to ... | bccCount: 1` without logging BCC addresses or email bodies.
5. **Verify 48-Hour Reconcile Retry:**
   Manually set `responseSheetEmailSentAt = null` on a finalized attempt in the database. Trigger `GET /api/internal/cron/payments-reconcile` and verify `testResponseSheetsRetried: 1` in the JSON response.

---

## Staff Account Type Migration & Endpoints

### 1. Conceptual Distinction: Account Type vs RBAC Role
- **Account Type (`Staff`):** Represents the administrative / staff user entity (`model Staff @@map("ContentCreator")`) and login identity.
- **RBAC Role (`CONTENT_CREATOR`):** The functional permission bundle stored in the `Role` table (`Role.name = 'CONTENT_CREATOR'`). Existing staff roles and fine-grained permissions (`content_creators:view`, `blogs:create`, `acts:create`, etc.) remain **strictly unchanged**.

### 2. Staff Management API Endpoints

| Method | Preferred Endpoint | Deprecated Alias | RBAC Permission | Response Key (New vs Legacy) |
|---|---|---|---|---|
| `POST` | `/api/admin/staff` | `/api/admin/content-creators` | `content_creators:create` | `{ staffMember: {...} }` vs `{ creator: {...} }` |
| `GET` | `/api/admin/staff` | `/api/admin/content-creators` | `content_creators:view` | `{ staff: [...] }` vs `{ creators: [...] }` |
| `GET` | `/api/admin/staff/:id` | `/api/admin/content-creators/:id` | `content_creators:view` | `{ staffMember: {...} }` vs `{ creator: {...} }` |
| `PUT` | `/api/admin/staff/:id/roles` | `/api/admin/content-creators/:id/roles` | `roles:manage` | `{ staffMember: {...} }` vs `{ creator: {...} }` |

*Note:* Deprecated endpoints set HTTP response headers:
- `Deprecation: true`
- `Link: </api/admin/staff>; rel="successor-version"`

### 3. Production Deployment Order

Follow this strict 4-step sequence during deployment:

1. **(a) Take Database Backup:**
   ```bash
   node scripts/generate_sql_backup.js
   # or via pg_dump if configured:
   # pg_dump -d "$DATABASE_URL" -F c -b -v -f pre_staff_migration_backup.dump
   ```
2. **(b) Apply Database Migration:**
   ```bash
   npx prisma migrate deploy
   ```
   Applies `20261128123000_add_staff_to_account_type_enum` (`ALTER TYPE "AccountType" ADD VALUE IF NOT EXISTS 'STAFF';`).
3. **(c) Deploy Application Code:**
   Deploy the updated backend application code to your hosting platform (Render, AWS, VPS, etc.).
4. **(d) Run Data Backfill Script:**
   ```bash
   # Step 1: Verify dry-run output without mutating data
   node scripts/backfill-staff-type.js --dry-run

   # Step 2: Apply the backfill to convert existing records
   node scripts/backfill-staff-type.js --apply
   ```





---

## Consultancy Coupons

Admin-managed promo codes for **Consultancy** bookings only (Advocate bookings do not support coupons).

### Rules
- **Consultancy only:** Advocate bookings are unchanged and do not accept coupon codes.
- **Code format:** Unique, stored uppercase, `^[A-Z0-9_-]{3,30}$`.
- **Discount types:**
  - `PERCENT`: whole number `1–99` (100% not allowed), optional `maxDiscount` cap in rupees.
  - `FLAT`: amount in rupees (`> 0`, stored in paise).
- **Per-user limit:** `perUserLimit` (integer `>= 1`, default `1`).
- **Availability:** Controlled by `isActive` toggle (no validity dates).
- **Minimum payable amount:** Final payable amount must be at least **₹1** (`100` paise). Any coupon that would reduce a package below ₹1 is **not applicable** to that package.
- **Server-side pricing:** The client only sends `couponCode`; the backend always computes the original price, discount, and final amount.
- **Redemption on PAID:** A coupon use is counted only when the payment transitions to `PAID` (`CouponRedemption` created in `syncPaymentFromRazorpay`). Opening/closing checkout does not consume a use.
- **Refunds:** Refunds return the **amount actually paid** (the discounted amount). **Coupon uses are NOT restored** after a refund.

### Price Math Examples
- **50% off (max ₹200) on ₹899 (30-min Video Call):** `floor(89900 * 50 / 100) = 44950` paise → capped at `20000` paise (₹200) → final **₹699**.
- **₹100 flat on ₹199 (15-min Call):** `19900 - 10000 = 9900` paise → final **₹99**.
- **₹199 flat on ₹199 (15-min Call):** `19900 - 19900 = 0` paise (`< 100` paise) → **not applicable** (`COUPON_NOT_APPLICABLE`).

### Admin Endpoints (`coupons:manage` permission; Main Admin bypasses)
- `GET /api/admin/coupons?status=active|inactive|all&search=&page=&limit=` — List coupons with `timesUsed` and `totalDiscountGiven`.
- `POST /api/admin/coupons` — Create coupon (`{ code, description?, discountType, percentOff?, flatAmount?, maxDiscount?, perUserLimit, isActive }`). Duplicate code returns `409`.
- `PATCH /api/admin/coupons/:id` — Partial update (`code` cannot be changed once used → `409`).
- `PATCH /api/admin/coupons/:id/status` — Toggle `{ isActive }`.
- `DELETE /api/admin/coupons/:id` — Soft delete (hidden from offers/list, redemption history kept).
- `GET /api/admin/coupons/:id/redemptions?page=&limit=` — Paginated redemptions with user (`fullName`, `email`), payment/booking reference, discount, and date.

### User Endpoints (`USER` auth)
- `GET /api/user/consultancy/offers` — Returns active, non-deleted coupons with `remainingUses > 0` that apply to at least one package:
  `[{ code, description, label, discountType, percentOff, flatAmount, maxDiscount, remainingUses }]` (rupees).
- `POST /api/user/consultancy/coupon/preview` — Rate limited to **20 req/min per user**. Body: `{ callType, duration, couponCode }`. Returns `{ valid: true, coupon: { code, label }, originalAmount, discount, finalAmount }` or `400 { valid: false, code, message }`.
- `POST /api/user/consultancy/checkout` — Accepts optional `couponCode`. Reuses an open checkout only if package **and** coupon/amount match; otherwise marks old `CREATED` (no attempts) order `EXPIRED` and creates a new Razorpay order for the discounted amount. Response `checkout` includes `originalAmount`, `discount`, `couponCode`.

### Display Fields
My Bookings (`GET /api/user/bookings`), My Payments (`GET /api/user/payments`), and Admin Payments (`GET /api/admin/payments`, `GET /api/admin/payments/:id`) include on the payment object (in rupees, `null`/`0` when no coupon):
```json
{ "originalAmount": 899, "discount": 450, "couponCode": "FIRST50", "amount": 449 }
```
The consultancy confirmation email includes `"Package price"`, `"Coupon (<CODE>) −₹X.XX"`, and `"Amount paid"` rows when a coupon discount is applied.

### Error Codes
| Code | HTTP | Message |
| :--- | :--- | :--- |
| `COUPON_INVALID` | `400` | This coupon code is not valid. |
| `COUPON_INACTIVE` | `400` | This coupon is no longer active. |
| `COUPON_LIMIT_REACHED` | `400` | You have already used this coupon the maximum number of times. |
| `COUPON_NOT_APPLICABLE` | `400` | This coupon can't be applied to this package. |

### Postman Flow
1. **Admin creates a coupon:** `POST /api/admin/coupons` with `{ "code": "FIRST50", "description": "50% off up to ₹200", "discountType": "PERCENT", "percentOff": 50, "maxDiscount": 200, "perUserLimit": 1, "isActive": true }`.
2. **User lists offers:** `GET /api/user/consultancy/offers` → sees `FIRST50` with `remainingUses: 1`.
3. **User previews coupon:** `POST /api/user/consultancy/coupon/preview` with `{ "callType": "VIDEO_CALL", "duration": 30, "couponCode": "first50" }` → `originalAmount: 899, discount: 200, finalAmount: 699`.
4. **Checkout & pay:** `POST /api/user/consultancy/checkout` with `couponCode: "FIRST50"` → complete test payment → `POST /api/user/consultancy/checkout/verify` → `GET /api/user/payments` shows `originalAmount: 899, discount: 200, couponCode: "FIRST50", amountRupees: 699`.
5. **Exceed perUserLimit:** `POST /api/user/consultancy/coupon/preview` again with `FIRST50` → `400 COUPON_LIMIT_REACHED`.
6. **Admin toggles inactive:** `PATCH /api/admin/coupons/:id/status` with `{ "isActive": false }` → `POST /api/user/consultancy/coupon/preview` → `400 COUPON_INACTIVE`, and it disappears from `GET /api/user/consultancy/offers`.
7. **Retry checkout with different coupon:** `POST /api/user/consultancy/checkout` with coupon A, then retry same package with coupon B → old `CREATED` order is marked `EXPIRED` and a new Razorpay order is created.
8. **Admin redemptions list:** `GET /api/admin/coupons/:id/redemptions` → shows user, bookingId, discount, and timestamp.
