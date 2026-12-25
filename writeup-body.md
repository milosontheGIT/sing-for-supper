- **Live app:** https://milosonthegit.github.io/sing-for-supper/
- **Code:** https://github.com/milosontheGIT/sing-for-supper
- **Notebook:** https://www.kaggle.com/code/mil0oo/sing-for-supper-the-data-science
- **Video:** https://youtu.be/bbyNsGgz_fo

## The idea

Pet owners already film their animals making silly noises, and they enjoy sharing them. Sing for Supper turns that habit into meals for shelter pets.

Record a meow, a howl or a woof, or upload a video. The app checks that it hears a cat or dog, tunes the sound and sings it as a duet with a shelter pet, backed by a recorded band. Photos of both pets sing along while a food bowl fills. Halfway through, with the bowl half full, the song stops. **A gift unlocks the rest and pays for that shelter pet's care.**

Most donation pages begin by asking a stranger to feel sorry for an animal. This one begins with the donor's own pet. The shelter pet is a partner in the song rather than a sad photo, and the result is something people want to send to friends. The friend who opens it hears the song and can record a pet of their own.

## Who pays, and how the money arrives

| Source | What they get | What reaches the shelter |
|---|---|---|
| **Gift**, RM5, RM15, RM40 or any amount | The full song, a video to keep, a shareable link | The gift minus the payment fee, shown before paying |
| **Supper Club**, RM15 a month | Every song unlocked | The same, every month |
| **Choir Night**, a sponsor | Its name on an evening when each new pet voice earns RM2 | RM2 per verified voice, up to RM1,000 |

Choir Night means people without money can still help: singing is enough.

Gifts are shown as days of care, using the sponsorship rates published by SPCA Kota Kinabalu: RM80 a month for a cat and RM120 for a dog [1]. Sing for Supper takes no cut.

In a live version, a payment provider would collect gifts and pay each checked rescuer's own account. The app already produces the ledger that needs: each row holds the pet, the source, the gift, the fee and the amount owed, and downloads as a spreadsheet. Rescuers can add a pet from a phone with a photo and a sound, or put a "Sing with me" button on a page they already have.

**Simulated in this demo:** checkout, receipts, the monthly club, the sponsor and its first 100 voices, and the payout ledger. The shelter pets are made up, but their photos and voices are real and openly licensed. **Working for real:** recording, the AI check, tuning, harmony, animation, video export, share links, repeat detection and adding a pet.

## The model work

Everything runs on the visitor's own device. The notebook tests each part on recordings the system never learned from.

**1. Is it really a cat or dog?** A sponsor should not pay for a person going "meow". We kept only FSD50K clips licensed for commercial use, took the body of YAMNet and trained a new last layer on 3,817 clips with four answers: cat, dog, person, other. Folds were split by uploader, so the same animal and microphone never sat on both sides. The cut-off was fixed on training data. The test clips came from different uploaders and were scored once, at the end.

| Unseen test clips | Pets kept | People let in | Other sounds let in |
|---|---|---|---|
| Sound texture only | 90% | 68% | 64% |
| YAMNet as published | 89% | 21% | 16% |
| **Ours** | **88%** | **10%** | **9%** |

The 95% intervals for ours are 83 to 92% for pets kept and 6 to 13% for people let in. Shrunk to 3.3 MB, the model runs in our own small JavaScript engine.

**2. Does it sing in tune, and still sound like a cat?** Our first version held every note perfectly flat. It was in tune and sounded terrible: a flat meow is a buzzer. So we measure both. We move each vibration of a meow onto the note, but keep much of its natural slide. A separate pitch meter checked 195 notes from 65 unseen pets, and our own model scored how cat-like each sung cat was.

| Method | Time in tune | Still a cat |
|---|---|---|
| Speed change only | 60% | 72% |
| Held flat | 99% | 21% |
| **Ours** | **84%** | **63%** |

Real recordings score 93%. Real instruments play the tune quietly underneath. Barks with no clear pitch keep their sound and play the rhythm.

**3. Has this recording been used before?** Each voice leaves a fingerprint of about 600 bytes that cannot be turned back into sound. On unseen clips it catches 99% of trimmed copies, 93% of messaging-app copies and 71% of copies played through a simulated speaker and room. It wrongly flags 0.03% of unrelated recordings.

## What it does not do

- Speeding a clip up by 6% beats the fingerprint 97% of the time. So each device can add only three voices a day, and the sponsor's total is fixed. One device can take at most RM6 a day.
- About one real pet in eight is turned away, often a faint dog behind traffic or rain. This never blocks a song or a gift. It only decides whether the sponsor pays.
- In this demo the sponsor rules run on the visitor's device, where they could be edited. Before real money moves, they must run on a server. They are written as one self-contained function for that reason.
- It has been tested in desktop Chromium at phone and desktop sizes, not yet with shelters or paying donors. Whether a song sounds good is a matter for ears, and our animal score is only a check on ourselves.

## Cost against money raised

No one has paid for a song yet, so this is a forecast. It draws 20,000 scenarios from wide ranges. The share of listeners who pay is centred on 2.1%, the median for freemium apps within 35 days [2].

| Per 1,000 monthly users | Low (10%) | Middle | High (90%) |
|---|---|---|---|
| **Reaches shelters** | **RM95** | **RM237** | **RM402** |
| AI cost | RM0 | RM0 | RM0 |
| Hosting | RM2.25 | RM2.25 | RM2.25 |

There is no AI bill because the model runs on the phone. Hosting assumes 5 MB per user at a paid rate, and is free on common static hosts at this size. A live version would also need a small database for the ledger, which is not included. The middle case pays for about 89 days of care for a cat.

Three findings shaped the design:

- **A sponsor night is the biggest driver of the forecast**, followed by the unlock rate. So Choir Night is a main tab, and the song stops when the bowl is half full.
- **A small sponsor is enough.** In a field experiment with 50,083 past donors, offering a match raised the share who gave from 1.8% to 2.2%, but matching 3:1 raised no more than 1:1 [3].
- **Fees eat small gifts.** A RM5 card gift loses 23% to fees and an e-wallet gift loses 3% [4], so e-wallet is selected first.

## Safe for pets and people

- Recordings and photos stay on the device. They leave it only if the owner shares a song, and then they travel inside the link itself. Links may be long, but there is no store of recordings to leak.
- The app asks for a sound the pet makes on its own, and asks owners not to startle a pet for a song.
- Nobody is shamed for not giving. Any gift from RM2 unlocks the song.

## Next

1. Run one Choir Night with a real rescuer and a small sponsor.
2. Test stopping the song at a third, a half and two-thirds, and keep whichever raises most.
3. Retrain the check on recordings that owners agree to share. The repository has the scripts.

## Sources and tools

Code is MIT licensed. Sounds: FSD50K, CC0 and CC BY clips only. Model body: YAMNet, Apache 2.0. Photos: Open Images, CC BY 2.0. The band is played from public-domain recordings by Versilian Studios, Karoryfer Samples and FreePats. Every author is credited in the repository. The app, analysis and this writeup were made with Claude, an AI assistant.

[1] Daily Express, 18 December 2025. [2] RevenueCat, *State of Subscription Apps 2026*. [3] Karlan and List, *American Economic Review*, 2007. [4] Stripe Malaysia price list, December 2026.
