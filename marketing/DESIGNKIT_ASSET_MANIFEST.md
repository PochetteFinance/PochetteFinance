# Pochette — 30-Day Instagram Launch Asset Manifest & QA Report

> **Verified:** 2026-12-26 · **Scope:** All deliverables under `marketing/` for the 30-day Instagram launch.
> **QA Status:** **PASS (0 dimension variances, 92/92 PNGs + 2 existing Reels verified, 0 stray temp files).**

---

## 1. QA Verification Summary

| Check | Expected | Verified | Status |
| :--- | :--- | :--- | :--- |
| **Profile Photo** (`marketing/profile/`) | 1 PNG (`1080×1080`) | 1 PNG (`1080×1080`, 17,549 B) | **PASS** |
| **Feed Posts 01–12** (`marketing/posts/post-01/`–`post-12/`) | 50 PNGs (`1080×1350`) | 50 PNGs (all 50 exact `1080×1350`, incl. `post-03/01.png`) | **PASS** |
| **Story Highlights** (`marketing/highlights/`) | 30 PNGs (`1080×1920`, 6 sets) | 30 PNGs (all 30 exact `1080×1920`, `start-here/` untouched) | **PASS** |
| **Daily Stories** (`marketing/stories/`) | 7 PNGs (`1080×1920`, Days 6–12) | 7 PNGs (all 7 exact `1080×1920`) | **PASS** |
| **Reel Covers** (`marketing/reels/covers/`) | 4 PNGs (`1080×1920`) | 4 PNGs (all 4 exact `1080×1920`) | **PASS** |
| **Existing Reels & SRTs** (`pochette-launch/`, `hey-pochette/`) | 2 MP4 + 2 SRT + 2 JPG | 2 MP4 + 2 SRT + 2 JPG (all non-zero) | **PASS** |
| **Stray Temp Files** (`.html`, `.js`, `.py`, `.zip` under `marketing/`) | 0 files | 0 files | **PASS** |
| **Copy & Fact Check** (`marketing/INSTAGRAM_READY_TO_POST.md` vs. Brand Fact Sheet `#4`) | Exact pricing + store caveat, 5 widget names, 7 UTM URLs | All verified exact match | **PASS** |

### QA Notes
1. **Unified Visual System:** All **87 newly produced PNGs** (1 Profile + 50 Feed Post slides + 25 Highlight slides + 7 Daily Stories + 4 Reel Covers) use the unified **Local Brand Render** pipeline with real local `Montserrat`/`DM Sans` fonts, `assets/images/pochette-mark.png`, and real `assets/images/hero-cards/*.jpg` card textures. The earlier `1080×1440` Canva variance on `post-03/01.png` has been resolved (`1080×1350`, 686,772 B).
2. **Path Naming vs. Copy Doc:** `marketing/INSTAGRAM_READY_TO_POST.md` uses early planned folder/filename slugs (e.g., `pochette-profile-1080.png`, `post-01-brand-manifesto/`, `reel-01-pochette-launch-cover.png`, and shifted daily story slugs). Use the **exact delivered paths** in Section 2 below when uploading.
3. **Copy Spot-Check (`marketing/INSTAGRAM_READY_TO_POST.md`):**
   - **Pricing:** Free (`$0`, local expense tracking, wallets, budgets; no invented caps), Plus (Preview `US$2.99/mo` or `US$29.99/yr`, Cloud Sync), Pro (Preview `US$4.99/mo` or `US$49.99/yr`, Pochette Voice, Smart Capture, Cloud AI & AI Advisor with explicit consent), plus App Store / Google Play store-price & tax caveat in Post 12, Highlight Pricing Slide 4, and `price` Saved Reply.
   - **Real Widget Names:** `Pochette Quick Voice`, `Pochette Quick Voice · Wide`, `Add expense`, `Upcoming bills`, `Monthly spending` — all 5 match `app.json`.
   - **UTM URLs:** All 7 exact URLs verified (Bio, Highlight `start_here`, Highlight `pricing`, DM `app`, Meta Ads `as1_interests`, Meta Ads `as2_broad`, Meta Ads `warm_14d`).

---

## 2. Deliverable Asset Map (`marketing/`)

### 2.1 Profile Photo

| Deliverable | Local Path | Count | Verified Dimensions | Source |
| :--- | :--- | :---: | :--- | :--- |
| **Profile Avatar** | `marketing/profile/profile-avatar.png` | 1 | `1080×1080` (17,549 B) | **Local Brand Render** (`Montserrat`/`DM Sans` + `pochette-mark.png`) |

---

### 2.2 Feed Posts (Posts 01–12 — 50 Slides Total)

| Deliverable | Local Folder & Filenames | Slides | Verified Dimensions | Source |
| :--- | :--- | :---: | :--- | :--- |
| **Post 01 — Brand Manifesto** | `marketing/posts/post-01/` (`01.png`–`06.png`) | 6 | `1080×1350` (all 6) | **Local Brand Render** (`Montserrat`/`DM Sans` + `pochette-mark.png`) |
| **Post 02 — Pain Point ("Where did $140 go?")** | `marketing/posts/post-02/` (`01.png`) | 1 | `1080×1350` | **Local Brand Render** (`Montserrat`/`DM Sans` + `pochette-mark.png`) |
| **Post 03 — Multi-Currency Wallets** | `marketing/posts/post-03/` (`01.png`–`05.png`) | 5 | `1080×1350` (all 5) | **Local Brand Render** (`Montserrat`/`DM Sans` + `pochette-mark.png`) |
| **Post 04 — Pochette Voice Offline Logging** | `marketing/posts/post-04/` (`01.png`–`04.png`) | 4 | `1080×1350` (all 4) | **Local Brand Render** (`Montserrat`/`DM Sans` + `pochette-mark.png`) |
| **Post 05 — Privacy First** | `marketing/posts/post-05/` (`01.png`–`05.png`) | 5 | `1080×1350` (all 5) | **Local Brand Render** (`Montserrat`/`DM Sans` + `pochette-mark.png`) |
| **Post 06 — Card Atelier Design Flex** | `marketing/posts/post-06/` (`01.png`–`04.png`) | 4 | `1080×1350` (all 4) | **Local Brand Render** (`Montserrat`/`DM Sans` + `pochette-mark.png` + 10 real `hero-cards/*.jpg`) |
| **Post 07 — Smart Capture Walkthrough** | `marketing/posts/post-07/` (`01.png`–`05.png`) | 5 | `1080×1350` (all 5) | **Local Brand Render** (`Montserrat`/`DM Sans` + `pochette-mark.png`) |
| **Post 08 — 3 Rules to Stop Feeling Broke on the 20th** | `marketing/posts/post-08/` (`01.png`–`06.png`) | 6 | `1080×1350` (all 6) | **Local Brand Render** (`Montserrat`/`DM Sans` + `pochette-mark.png`) |
| **Post 09 — Home Screen Widgets & Hide Balances** | `marketing/posts/post-09/` (`01.png`–`04.png`) | 4 | `1080×1350` (all 4) | **Local Brand Render** (`Montserrat`/`DM Sans` + `pochette-mark.png`) |
| **Post 10 — Insights, Budgets & AI Advisor** | `marketing/posts/post-10/` (`01.png`–`05.png`) | 5 | `1080×1350` (all 5) | **Local Brand Render** (`Montserrat`/`DM Sans` + `pochette-mark.png`) |
| **Post 11 — Notes App vs. Spreadsheets vs. Pochette** | `marketing/posts/post-11/` (`01.png`) | 1 | `1080×1350` | **Local Brand Render** (`Montserrat`/`DM Sans` + `pochette-mark.png`) |
| **Post 12 — Transparent Pricing: Free / Plus / Pro** | `marketing/posts/post-12/` (`01.png`–`04.png`) | 4 | `1080×1350` (all 4) | **Local Brand Render** (`Montserrat`/`DM Sans` + `pochette-mark.png`) |

---

### 2.3 Story Highlights (6 Sets — 30 Slides Total)

| Highlight | Local Folder & Filenames | Slides | Verified Dimensions | Source |
| :--- | :--- | :---: | :--- | :--- |
| **Start Here** | `marketing/highlights/start-here/` (`00-cover-start-here.png`, `01-story-welcome.png`, `02-story-multi-wallet.png`, `03-story-app-preview.png`, `04-story-download-cta.png`) | 5 | `1080×1920` (all 5) | **Existing Preserved** (untouched) |
| **Features** | `marketing/highlights/features/` (`00-cover-features.png`, `01.png`–`05.png`) | 6 | `1080×1920` (all 6) | **Local Brand Render** (`Montserrat`/`DM Sans` + `pochette-mark.png`) |
| **Voice** | `marketing/highlights/voice/` (`00-cover-voice.png`, `01.png`–`04.png`) | 5 | `1080×1920` (all 5) | **Local Brand Render** (`Montserrat`/`DM Sans` + `pochette-mark.png`) |
| **Privacy** | `marketing/highlights/privacy/` (`00-cover-privacy.png`, `01.png`–`03.png`) | 4 | `1080×1920` (all 4) | **Local Brand Render** (`Montserrat`/`DM Sans` + `pochette-mark.png`) |
| **Pricing** | `marketing/highlights/pricing/` (`00-cover-pricing.png`, `01.png`–`04.png`) | 5 | `1080×1920` (all 5) | **Local Brand Render** (`Montserrat`/`DM Sans` + `pochette-mark.png`) |
| **FAQ** | `marketing/highlights/faq/` (`00-cover-faq.png`, `01.png`–`04.png`) | 5 | `1080×1920` (all 5) | **Local Brand Render** (`Montserrat`/`DM Sans` + `pochette-mark.png`) |

---

### 2.4 Daily Stories (Days 6–12 — 7 Slides Total)

| Deliverable | Local Path | Count | Verified Dimensions | Source |
| :--- | :--- | :---: | :--- | :--- |
| **Day 6 — This or That (Dark vs. Warm Stone)** | `marketing/stories/day-06-this-or-that.png` | 1 | `1080×1920` (169,080 B) | **Local Brand Render** (`Montserrat`/`DM Sans` + `pochette-mark.png`) |
| **Day 7 — Hide Balances (`••••`) Café Privacy** | `marketing/stories/day-07-hide-balances.png` | 1 | `1080×1920` (522,680 B) | **Local Brand Render** (`Montserrat`/`DM Sans` + `pochette-mark.png`) |
| **Day 8 — Tracker Poll** | `marketing/stories/day-08-tracker-poll.png` | 1 | `1080×1920` (138,996 B) | **Local Brand Render** (`Montserrat`/`DM Sans` + `pochette-mark.png`) |
| **Day 9 — Card Atelier Slider** | `marketing/stories/day-09-card-slider.png` | 1 | `1080×1920` (663,949 B) | **Local Brand Render** (`Montserrat`/`DM Sans` + `pochette-mark.png`) |
| **Day 10 — Airplane Mode Voice Tip** | `marketing/stories/day-10-airplane-voice.png` | 1 | `1080×1920` (158,592 B) | **Local Brand Render** (`Montserrat`/`DM Sans` + `pochette-mark.png`) |
| **Day 11 — Is Pochette Free? Teaser** | `marketing/stories/day-11-is-it-free.png` | 1 | `1080×1920` (280,174 B) | **Local Brand Render** (`Montserrat`/`DM Sans` + `pochette-mark.png`) |
| **Day 12 — Behind the Build Q&A** | `marketing/stories/day-12-bts-story.png` | 1 | `1080×1920` (140,744 B) | **Local Brand Render** (`Montserrat`/`DM Sans` + `pochette-mark.png`) |

---

### 2.5 Reel Covers (4 Covers Total)

| Deliverable | Local Path | Count | Verified Dimensions | Source |
| :--- | :--- | :---: | :--- | :--- |
| **Reel #1 Launch Cover** (`pochette-launch.mp4`) | `marketing/reels/covers/cover-pochette-launch.png` | 1 | `1080×1920` (811,932 B) | **Local Brand Render** (`Montserrat`/`DM Sans` + `pochette-mark.png`) |
| **Bonus Reel Cover** (`hey-pochette.mp4`) | `marketing/reels/covers/cover-hey-pochette.png` | 1 | `1080×1920` (312,178 B) | **Local Brand Render** (`Montserrat`/`DM Sans` + `pochette-mark.png`) |
| **Reel #2 Cover** (Coffee Voice POV) | `marketing/reels/covers/cover-reel-02-coffee-pov.png` | 1 | `1080×1920` (237,026 B) | **Local Brand Render** (`Montserrat`/`DM Sans` + `pochette-mark.png`) |
| **Reel #3 Cover** (Airplane Mode Privacy) | `marketing/reels/covers/cover-reel-03-privacy.png` | 1 | `1080×1920` (364,689 B) | **Local Brand Render** (`Montserrat`/`DM Sans` + `pochette-mark.png`) |

---

### 2.6 Existing Reels & Captions (Preserved)

| Deliverable | Local Folder & Files | Verified Size | Source |
| :--- | :--- | :--- | :--- |
| **Reel #1 — 30s Launch Reel** | `marketing/pochette-launch/pochette-launch.mp4`<br>`marketing/pochette-launch/pochette-launch.en.srt`<br>`marketing/pochette-launch/pochette-cover.jpg` | `49,417,224 B`<br>`1,104 B`<br>`305,940 B` | **Existing Preserved** |
| **Bonus Reel — Hey Pochette Voice Demo** | `marketing/hey-pochette/hey-pochette.mp4`<br>`marketing/hey-pochette/hey-pochette.en.srt`<br>`marketing/hey-pochette/hey-pochette-cover.jpg` | `23,267,294 B`<br>`731 B`<br>`385,939 B` | **Existing Preserved** |

---

## Appendix A (Historical): Superseded Canva Drafts

The following 10 Canva designs were generated during an earlier pass and subsequently replaced on disk by the unified Local Brand Render assets above (Profile, Post 07, and Post 12 hit Canva `quota_exceeded`). Kept here for historical/edit reference only:

| Deliverable | `design_id` | Canva Edit URL | Notes |
| :--- | :--- | :--- | :--- |
| Post 01 — Brand Manifesto | `DAHe1mUtpGw` | [Edit URL](https://canva.link/s4kjfxz749qds64) | 6 slides — superseded by Local Brand Render |
| Post 02 — Pain Point | `DAHe1vB1BSE` | [Edit URL](https://canva.link/m4rd8oysfockoff) | 1 slide — superseded by Local Brand Render |
| Post 03 — Multi-Currency Wallets (Cover) | `DAHe1uwpGuY` | [Edit URL](https://canva.link/1jx6ho2gc7obynq) | 1 slide (`1080×1440`) — superseded by Local Brand Render (`1080×1350`) |
| Post 04 — Pochette Voice Offline Logging | `DAHe1luH4bk` | [Edit URL](https://canva.link/6na67171ns6cfdc) | 4 slides — superseded by Local Brand Render |
| Post 05 — Privacy First | `DAHe1pu99GM` | [Edit URL](https://canva.link/7q0f8mz3x1ojeaz) | 5 slides — superseded by Local Brand Render |
| Post 06 — Card Atelier Design Flex | `DAHe1k1Tw4U` | [Edit URL](https://canva.link/ieg5vsfit8qvhlh) | 4 slides — superseded by Local Brand Render |
| Post 08 — 3 Rules to Stop Feeling Broke on the 20th | `DAHe1pwDTfU` | [Edit URL](https://canva.link/t9tog5nb3csw2w2) | 6 slides — superseded by Local Brand Render |
| Post 09 — Home Screen Widgets & Hide Balances | `DAHe1skcDtw` | [Edit URL](https://canva.link/mfkuc9w04vsppo1) | 4 slides — superseded by Local Brand Render |
| Post 10 — Insights, Budgets & AI Advisor | `DAHe1g-nPrY` | [Edit URL](https://canva.link/e7as1cpdf1v8rjd) | 5 slides — superseded by Local Brand Render |
| Post 11 — Notes App vs. Spreadsheets vs. Pochette | `DAHe1jCtRJc` | [Edit URL](https://canva.link/w12n02lzlur16aa) | 1 slide — superseded by Local Brand Render |

---

## Appendix B (Historical): Paused Designkit Rooms (`next_action: "recharge"`)

During initial generation, the Designkit account reached `available_amount: 0` (`next_action: "recharge"` — [Designkit Top-Up](https://www.designkit.com/pricing?channel=hw&from=mcp&utm_campaign=DKG_Web_antigravity_0_antigravity-plugin&utm_medium=propro&utm_source=antigravity)). All 29 created Designkit rooms were halted before emitting artifacts and superseded by the verified Local Brand Render assets above. Listed below for audit/resume reference only:

| Wave | Deliverable | `room_id` | Room URL |
| :--- | :--- | :--- | :--- |
| `posts-a` | Profile Photo *(hit `recharge` at seq 7)* | `MTMxMTA1NTkxOQ-1fbacd08200e4341b84509d6c9916883-17982931636998` | [Open Room](https://www.designkit.com/ai-agent/team?room_id=MTMxMTA1NTkxOQ-1fbacd08200e4341b84509d6c9916883-17982931636998&channel=hw&utm_source=antigravity&utm_medium=propro&utm_campaign=DKG_Web_antigravity_0_antigravity-plugin&from=mcp) |
| `posts-a` | Post 01 — Brand Manifesto | `MTMxMTA1NTkxOQ-b5bf97721efa424392d269cf0fb91b0e-17982931682235` | [Open Room](https://www.designkit.com/ai-agent/team?room_id=MTMxMTA1NTkxOQ-b5bf97721efa424392d269cf0fb91b0e-17982931682235&channel=hw&utm_source=antigravity&utm_medium=propro&utm_campaign=DKG_Web_antigravity_0_antigravity-plugin&from=mcp) |
| `posts-a` | Post 02 — Pain Point | `MTMxMTA1NTkxOQ-a74d1e13ff5a4a22bdc9c962edad35c1-17982931776841` | [Open Room](https://www.designkit.com/ai-agent/team?room_id=MTMxMTA1NTkxOQ-a74d1e13ff5a4a22bdc9c962edad35c1-17982931776841&channel=hw&utm_source=antigravity&utm_medium=propro&utm_campaign=DKG_Web_antigravity_0_antigravity-plugin&from=mcp) |
| `posts-a` | Post 03 — Multi-Currency Wallets | `MTMxMTA1NTkxOQ-8a3250541f2048249ba240256df8b337-17982931782306` | [Open Room](https://www.designkit.com/ai-agent/team?room_id=MTMxMTA1NTkxOQ-8a3250541f2048249ba240256df8b337-17982931782306&channel=hw&utm_source=antigravity&utm_medium=propro&utm_campaign=DKG_Web_antigravity_0_antigravity-plugin&from=mcp) |
| `posts-a` | Post 04 — Pochette Voice Offline Logging | `MTMxMTA1NTkxOQ-d4a245005c5342dba364aee6eec4390f-17982931790128` | [Open Room](https://www.designkit.com/ai-agent/team?room_id=MTMxMTA1NTkxOQ-d4a245005c5342dba364aee6eec4390f-17982931790128&channel=hw&utm_source=antigravity&utm_medium=propro&utm_campaign=DKG_Web_antigravity_0_antigravity-plugin&from=mcp) |
| `posts-a` | Post 05 — Privacy First | `MTMxMTA1NTkxOQ-ba80cd0000fd42b6a1d17b3fe7878e60-17982931795904` | [Open Room](https://www.designkit.com/ai-agent/team?room_id=MTMxMTA1NTkxOQ-ba80cd0000fd42b6a1d17b3fe7878e60-17982931795904&channel=hw&utm_source=antigravity&utm_medium=propro&utm_campaign=DKG_Web_antigravity_0_antigravity-plugin&from=mcp) |
| `posts-a` | Post 06 — Card Atelier Design Flex | `MTMxMTA1NTkxOQ-25058c839b7d4521b80d88ba8b5d525c-17982931801496` | [Open Room](https://www.designkit.com/ai-agent/team?room_id=MTMxMTA1NTkxOQ-25058c839b7d4521b80d88ba8b5d525c-17982931801496&channel=hw&utm_source=antigravity&utm_medium=propro&utm_campaign=DKG_Web_antigravity_0_antigravity-plugin&from=mcp) |
| `posts-b` | Post 07 — Smart Capture Walkthrough | `MTMxMTA1NTkxOQ-0bc9eeda3b3b43c198f33e93e1c3a9af-17982931840971` | [Open Room](https://www.designkit.com/ai-agent/team?room_id=MTMxMTA1NTkxOQ-0bc9eeda3b3b43c198f33e93e1c3a9af-17982931840971&channel=hw&utm_source=antigravity&utm_medium=propro&utm_campaign=DKG_Web_antigravity_0_antigravity-plugin&from=mcp) |
| `posts-b` | Post 08 — 3 Rules to Stop Feeling Broke on the 20th | `MTMxMTA1NTkxOQ-8cac0e8edd4e4aa9b99ff91f58b6ef6c-17982931846429` | [Open Room](https://www.designkit.com/ai-agent/team?room_id=MTMxMTA1NTkxOQ-8cac0e8edd4e4aa9b99ff91f58b6ef6c-17982931846429&channel=hw&utm_source=antigravity&utm_medium=propro&utm_campaign=DKG_Web_antigravity_0_antigravity-plugin&from=mcp) |
| `posts-b` | Post 09 — Home Screen Widgets & Hide Balances | `MTMxMTA1NTkxOQ-bedcda6276df4ac0be57d8224b1ef476-17982931851692` | [Open Room](https://www.designkit.com/ai-agent/team?room_id=MTMxMTA1NTkxOQ-bedcda6276df4ac0be57d8224b1ef476-17982931851692&channel=hw&utm_source=antigravity&utm_medium=propro&utm_campaign=DKG_Web_antigravity_0_antigravity-plugin&from=mcp) |
| `posts-b` | Post 10 — Insights, Budgets & AI Advisor | `MTMxMTA1NTkxOQ-48e1ec3375c44b1e98769818a52f3136-17982931858279` | [Open Room](https://www.designkit.com/ai-agent/team?room_id=MTMxMTA1NTkxOQ-48e1ec3375c44b1e98769818a52f3136-17982931858279&channel=hw&utm_source=antigravity&utm_medium=propro&utm_campaign=DKG_Web_antigravity_0_antigravity-plugin&from=mcp) |
| `posts-b` | Post 11 — Notes App vs. Spreadsheets vs. Pochette | `MTMxMTA1NTkxOQ-4b43365484994c6c86f189ab386aaf2b-17982931865187` | [Open Room](https://www.designkit.com/ai-agent/team?room_id=MTMxMTA1NTkxOQ-4b43365484994c6c86f189ab386aaf2b-17982931865187&channel=hw&utm_source=antigravity&utm_medium=propro&utm_campaign=DKG_Web_antigravity_0_antigravity-plugin&from=mcp) |
| `posts-b` | Post 12 — Transparent Pricing: Free / Plus / Pro | `MTMxMTA1NTkxOQ-17399977a82946d4a518dc9a25326349-17982931871326` | [Open Room](https://www.designkit.com/ai-agent/team?room_id=MTMxMTA1NTkxOQ-17399977a82946d4a518dc9a25326349-17982931871326&channel=hw&utm_source=antigravity&utm_medium=propro&utm_campaign=DKG_Web_antigravity_0_antigravity-plugin&from=mcp) |
| `stories-highlights` | Highlight: Features | `MTMxMTA1NTkxOQ-679450340f2545bfacb54338be271480-17982931835216` | [Open Room](https://www.designkit.com/ai-agent/team?room_id=MTMxMTA1NTkxOQ-679450340f2545bfacb54338be271480-17982931835216&channel=hw&utm_source=antigravity&utm_medium=propro&utm_campaign=DKG_Web_antigravity_0_antigravity-plugin&from=mcp) |
| `stories-highlights` | Highlight: Voice | `MTMxMTA1NTkxOQ-fe0d9a08549d4ff4ad0bd3f38547caaa-17982931842170` | [Open Room](https://www.designkit.com/ai-agent/team?room_id=MTMxMTA1NTkxOQ-fe0d9a08549d4ff4ad0bd3f38547caaa-17982931842170&channel=hw&utm_source=antigravity&utm_medium=propro&utm_campaign=DKG_Web_antigravity_0_antigravity-plugin&from=mcp) |
| `stories-highlights` | Highlight: Privacy | `MTMxMTA1NTkxOQ-5c4507deb1ea4940b75b0394d24b5c09-17982931848489` | [Open Room](https://www.designkit.com/ai-agent/team?room_id=MTMxMTA1NTkxOQ-5c4507deb1ea4940b75b0394d24b5c09-17982931848489&channel=hw&utm_source=antigravity&utm_medium=propro&utm_campaign=DKG_Web_antigravity_0_antigravity-plugin&from=mcp) |
| `stories-highlights` | Highlight: Pricing | `MTMxMTA1NTkxOQ-0e40b807c90246bc8c79b8bfac2ef81d-17982931854175` | [Open Room](https://www.designkit.com/ai-agent/team?room_id=MTMxMTA1NTkxOQ-0e40b807c90246bc8c79b8bfac2ef81d-17982931854175&channel=hw&utm_source=antigravity&utm_medium=propro&utm_campaign=DKG_Web_antigravity_0_antigravity-plugin&from=mcp) |
| `stories-highlights` | Highlight: FAQ | `MTMxMTA1NTkxOQ-c58d79ed2f6f43acb2bd0040650e4375-17982931860538` | [Open Room](https://www.designkit.com/ai-agent/team?room_id=MTMxMTA1NTkxOQ-c58d79ed2f6f43acb2bd0040650e4375-17982931860538&channel=hw&utm_source=antigravity&utm_medium=propro&utm_campaign=DKG_Web_antigravity_0_antigravity-plugin&from=mcp) |
| `stories-daily` | Day 6 Story — This or That | `MTMxMTA1NTkxOQ-b14d5d4096c248dba158f38fc2261a25-17982931831099` | [Open Room](https://www.designkit.com/ai-agent/team?room_id=MTMxMTA1NTkxOQ-b14d5d4096c248dba158f38fc2261a25-17982931831099&channel=hw&utm_source=antigravity&utm_medium=propro&utm_campaign=DKG_Web_antigravity_0_antigravity-plugin&from=mcp) |
| `stories-daily` | Day 7 Story — Hide Balances | `MTMxMTA1NTkxOQ-eedfd7642bc5477eb443f734d3f666ab-17982931836932` | [Open Room](https://www.designkit.com/ai-agent/team?room_id=MTMxMTA1NTkxOQ-eedfd7642bc5477eb443f734d3f666ab-17982931836932&channel=hw&utm_source=antigravity&utm_medium=propro&utm_campaign=DKG_Web_antigravity_0_antigravity-plugin&from=mcp) |
| `stories-daily` | Day 8 Story — Tracker Poll | `MTMxMTA1NTkxOQ-781e1f9cf2484e66b310bacefc3e68cb-17982931842804` | [Open Room](https://www.designkit.com/ai-agent/team?room_id=MTMxMTA1NTkxOQ-781e1f9cf2484e66b310bacefc3e68cb-17982931842804&channel=hw&utm_source=antigravity&utm_medium=propro&utm_campaign=DKG_Web_antigravity_0_antigravity-plugin&from=mcp) |
| `stories-daily` | Day 9 Story — Card Atelier Slider | `MTMxMTA1NTkxOQ-b8c7197c3d8b4fe0a0524df230842908-17982931853253` | [Open Room](https://www.designkit.com/ai-agent/team?room_id=MTMxMTA1NTkxOQ-b8c7197c3d8b4fe0a0524df230842908-17982931853253&channel=hw&utm_source=antigravity&utm_medium=propro&utm_campaign=DKG_Web_antigravity_0_antigravity-plugin&from=mcp) |
| `stories-daily` | Day 10 Story — Airplane Mode Voice | `MTMxMTA1NTkxOQ-85cee8cf4d7243128043b33a8177dfd7-17982931858746` | [Open Room](https://www.designkit.com/ai-agent/team?room_id=MTMxMTA1NTkxOQ-85cee8cf4d7243128043b33a8177dfd7-17982931858746&channel=hw&utm_source=antigravity&utm_medium=propro&utm_campaign=DKG_Web_antigravity_0_antigravity-plugin&from=mcp) |
| `stories-daily` | Day 11 Story — Is Pochette Free? | `MTMxMTA1NTkxOQ-97423ec00e2a482dae60326d6bea06a5-17982931864289` | [Open Room](https://www.designkit.com/ai-agent/team?room_id=MTMxMTA1NTkxOQ-97423ec00e2a482dae60326d6bea06a5-17982931864289&channel=hw&utm_source=antigravity&utm_medium=propro&utm_campaign=DKG_Web_antigravity_0_antigravity-plugin&from=mcp) |
| `stories-daily` | Day 12 Story — Behind the Build Q&A | `MTMxMTA1NTkxOQ-d8986c12332842c8bcfeabf7c2591d58-17982931874579` | [Open Room](https://www.designkit.com/ai-agent/team?room_id=MTMxMTA1NTkxOQ-d8986c12332842c8bcfeabf7c2591d58-17982931874579&channel=hw&utm_source=antigravity&utm_medium=propro&utm_campaign=DKG_Web_antigravity_0_antigravity-plugin&from=mcp) |
| `video-covers` | Reel Cover 1 — Launch Reel | `MTMxMTA1NTkxOQ-6c83b4fca6d64288a402185c38da0e36-17982931810449` | [Open Room](https://www.designkit.com/ai-agent/team?room_id=MTMxMTA1NTkxOQ-6c83b4fca6d64288a402185c38da0e36-17982931810449&channel=hw&utm_source=antigravity&utm_medium=propro&utm_campaign=DKG_Web_antigravity_0_antigravity-plugin&from=mcp) |
| `video-covers` | Reel Cover 2 — Hey Pochette | `MTMxMTA1NTkxOQ-a4a6d4d23e5c4dd191e7cc83ce44d1dd-17982931820715` | [Open Room](https://www.designkit.com/ai-agent/team?room_id=MTMxMTA1NTkxOQ-a4a6d4d23e5c4dd191e7cc83ce44d1dd-17982931820715&channel=hw&utm_source=antigravity&utm_medium=propro&utm_campaign=DKG_Web_antigravity_0_antigravity-plugin&from=mcp) |
| `video-covers` | Reel Cover 3 — Reel #2 Coffee Voice POV | `MTMxMTA1NTkxOQ-26be1b4b784f4a0cafe0ca41ca334b3a-17982931842368` | [Open Room](https://www.designkit.com/ai-agent/team?room_id=MTMxMTA1NTkxOQ-26be1b4b784f4a0cafe0ca41ca334b3a-17982931842368&channel=hw&utm_source=antigravity&utm_medium=propro&utm_campaign=DKG_Web_antigravity_0_antigravity-plugin&from=mcp) |
| `video-covers` | Reel Cover 4 — Reel #3 Bank Privacy | `MTMxMTA1NTkxOQ-2f40944bc0a34cccacec3368c82131df-17982931848978` | [Open Room](https://www.designkit.com/ai-agent/team?room_id=MTMxMTA1NTkxOQ-2f40944bc0a34cccacec3368c82131df-17982931848978&channel=hw&utm_source=antigravity&utm_medium=propro&utm_campaign=DKG_Web_antigravity_0_antigravity-plugin&from=mcp) |
