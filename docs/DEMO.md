# Mess+ Private Demo Runbook (~90 Seconds)

This script is for a **private local screen recording** (`http://localhost:5173`) demonstrating the Mess+ concept. All interactions work silently (readable with audio muted) and use the **local MCP simulator** by default.

> **Private presenter notes (survey evidence — do NOT fabricate extras or put on public marketing cards):**
> Our 17–20 Dec 2026 campus survey had 14 responses. Twelve answered the seven-day abandonment question. Ten abandoned at least one intended online order. Five of those ten ate mess food instead after the most recent instance (three cited cost, two could not find suitable food). The survey did *not* establish which app, mealtime, demand for a side, or willingness to pay ₹59.

---

## Pre-Take Checklist

1. Run `npm run dev` and open two tabs side by side (or switch cleanly via role nav):
   - Tab 1: `http://localhost:5173/student`
   - Tab 2 (optional for live SSE sync): `http://localhost:5173/kitchen`
2. Open **Demo** (bottom-right) → select **One more needed** (resets to `14 paid · 1 more needed`, `6:20 PM IST`).
3. Optional: click **Recording view (Esc exits)** to hide extra presenter chrome while retaining `"Student concept · Simulated checkout"` and source badges.
4. Keep `.env` absent (mock mode) so zero external credentials or network calls appear on screen.

---

## Timed 90-Second Click Sequence

| Time | On-Screen Action | Spoken Script |
| --- | --- | --- |
| **0–12 s** | On `/student`, toggle **Mess only · ₹0 extra** then back to **Add chana · ₹59**. Watch the separate chana bowl slide in/out while the mess thali stays intact. | “What if I like the rice and dal, but want a different curry? I can keep my dinner and add just one side.” |
| **12–30 s** | Switch to **Operator** → **Pairing** → click **Find a complementary side** (`North Indian`) → select **Campus Curry Co.** → click **Find chana masala**. Keep the **`Simulator`** badge visible. | “We’re using a local MCP simulator. The operator checks a nearby menu and matches a dish to tonight’s meal. The proposed campus portion and ₹59 price are separate.” |
| **30–45 s** | Switch to **Student** → **Review ₹59 add-on** → **Simulate ₹59 payment**. Watch `14 paid · 1 more needed` become `15` (`Minimum met. Final count at 6:30 PM.`). | “I pay only my own ₹59. I don’t need to find friends or collect their money.” |
| **45–60 s** | Open **Demo** → **Jump to 6:30 PM (process cutoff)**. Go to **Kitchen** showing the **single ticket** (`15 × ₹43 = ₹645` payout incl. packaging) → **Start preparation** → **Mark 15 portions packed**. | “At cutoff, 15 reservations become one preparation ticket and one campus drop.” |
| **60–75 s** | Go to **Pickup** → **Collect batch (15 packs)** → **Confirm handoff of 15 packs**. Peek at **Student → My reservation** to show the 6-digit code & QR, then back on **Pickup** click **Simulate scan** (`1 handed out · 14 remaining`), then click **Replay last scan** (`Already collected`). | “Each student collects a sealed portion. The same pickup code cannot be used twice.” |
| **75–85 s** | Open **Demo** → **Missed minimum** (`13 of 15 needed`) → **Review ₹59 add-on** → **Simulate ₹59 payment** (`14 of 15 joined`) → **Demo → Jump to 6:30 PM** (`₹59 refund initiated · simulation`) → **Finish simulated refunds** (`₹59 refunded · simulation`). | “If the minimum is missed, preparation never starts and the simulated payment is refunded.” |
| **85–90 s** | Open **Operator → Economics** (shows ₹885 payments, ₹645 payout, ₹90 other, ₹120 shared, **₹30** contribution at 15; pilot metric labelled `Requires a real pilot`). | “The pilot measures new contribution after accounting for displaced full orders.” |

*(Tip: if switching to **staging** later, say “staging data” in the 12–30 s segment. Claim live discovery only after an observed live connection.)*

---

## Optional Longer Branch: “Plan dinner” (Zero Pre-Seeded Orders)

1. Open **Demo** → **Plan dinner** (blank draft, 0 payments).
2. In **Operator → Pairing**: **Find a complementary side** → select **Campus Curry Co.** → **Find chana masala** → **Check rule & prepare draft** → **Open simulated batch** (starts at `0`).
3. Click **Simulate 14 other residents joining** (populates 14 real reservation records through domain rules).
4. Switch to **Student** — the batch now shows `14 paid · 1 more needed` and uses the exact dish matched by Operator.

---

## Quick Recovery After a Failed Take

- Open **Demo** → click **One more needed** (or **Ready to collect** to retake only the QR redemption clip).
- Resetting advances the generation ID and invalidates old codes/dialogs across every open tab immediately.
- Press **`Esc`** at any time to exit Recording view or close the Demo drawer/sheet.
