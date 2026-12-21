# Mess+ private walkthrough

Use the local build at [Student](http://127.0.0.1:4180/student). For a fresh launch in PowerShell from the project folder, run these commands.

```powershell
npm run build
$env:FOOD_PROVIDER = 'mock'
$env:PORT = '4180'
npm start
```

The clock starts paused at 6:20 PM IST. Use **Demo tools** in the header to switch roles. Open **Rehearse success · 14 others** for a fresh take. A second tab at `/kitchen` follows the same batch. Leave the tools drawer closed between cuts. All checkout and fulfilment are simulated. The crowd is fictional.

## 90-second edit

| Time | Picture and controls | Narration |
| --- | --- | --- |
| 0–7 s | Hold on the full plate and price at `/student`. | “Five of ten students who dropped a planned order ate mess food instead. What if they could change just the curry?” |
| 7–17 s | Select **Mess only · ₹0 extra**, then **With chana · ₹59**. Hold on the last empty bowl. | “Dinner is already there. One more person can take this batch from fourteen to fifteen.” |
| 17–30 s | Record this insert separately at `/operator`. Use **Find kitchens** with North Indian, choose **Campus Curry Co.**, show **Curries & Gravies**, then **Find chana masala**. Open **How we found it**. | If the label reads Local MCP simulator, say “This demo uses a local MCP simulator.” If it reads Fixture data, say “This demo uses fixture data.” The retail portion is unspecified. The 125 g offer is a separate proposal. |
| 30–43 s | Return to **Student**. Choose **Review add-on · ₹59** at `/student`, then **Simulate ₹59 payment** at `/student/review`. Hold on **You made it 15** and **Minimum met** at `/student/order`. | “I pay for my own portion. The kitchen waits for the final count.” |
| 43–57 s | **Demo tools → Jump to 6:30 PM**. Cut to `/kitchen`, then **Start preparation → Mark 15 packed → Go to Pickup**. At `/pickup`, select **Collect batch → Confirm handoff**. | “One ticket, fifteen sealed packs, one trip to Counter A.” |
| 57–69 s | **Student** shows the single-use QR and six digits. Return to **Pickup → Demo scan → Replay last scan**. Hold on **Already collected** and the unchanged count. Return to **Student**. | “One collection per student. Fourteen portions remain.” |
| 69–79 s | **Demo tools → Rehearse missed minimum · 13 others**. Review and simulate again, then **Jump to 6:30 PM**. Show pending, then **Demo tools → Finish simulated refunds**. | “Only fourteen joined. Nothing was prepared. My simulated ₹59 was refunded.” |
| 79–90 s | Use a separate take with the 14-person scene at `/operator?tab=economics`. Select **15 portions**, then **20 portions**. Hold on +₹30, then +₹80. | “These contributions are projections based on assumptions. How many extra purchases can we create without losing full orders?” |

The survey prompted the optional side. It did not establish price, portion size, frequency or dinner timing. Keep the survey context in the private narration.

## Retakes and checks

- **Empty draft** opens Pairing. After the three discovery steps, choose **Use this side → Open simulated batch → Simulate 14 other residents joining**. A draft created alongside paid commitments leaves them unchanged.
- **Fail next payment** arms one failure. Close the drawer, simulate and retry. **Reset current scene** restarts a take. Restarting the server clears all in-memory state.
- **Batch** at `/operator?tab=batch` shows ticket, trip, collection and refund counts. **Higher kitchen cost** models ₹48 per serving at 15 portions. Use the slider to reach 20 at that payout. **Edit assumptions → Reset** restores the base case.
- Keep the private captures in `.qa/astra/`. Pickup credentials in recordings are scene-specific. No public upload is needed.