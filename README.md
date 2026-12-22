# Prayag Yatra

A one-page site where visitors to Prayagraj ask for the price of a stay, cab,
bike or bus. The request is written out as a WhatsApp message that the visitor
sends to the booking desk. There is no server and no database.

`original/index.html` is the first version, kept for reference.

## Before it goes live

Open `js/config.js` and fill in:

| Setting | What to put |
| --- | --- |
| `whatsapp` | Booking desk WhatsApp number, country code first, digits only: `919876543210` |
| `phone` | Number for the Call buttons: `+919876543210` |
| `defaultLang` | `hi` or `en` |
| `look` | `sangam`, `mela` or `ota` |

Until `whatsapp` is set, the site still opens WhatsApp with the message written
out, but the visitor has to pick the contact, and a yellow notice says so.

## Run it

    python3 -m http.server 4173 --bind 127.0.0.1

Then open http://127.0.0.1:4173/. Add `?pick=1` to switch between the three
looks, `?look=mela` or `?lang=en` to open one directly.

## Deploy

It is a static site, so Vercel needs no build step:

    vercel            # preview
    vercel --prod     # live

`vercel.json` sets the security headers and image caching. `.vercelignore`
keeps `original/` and `tools/` off the live site.

## Changing words or facts

Every word and fact is in `js/content.js`, in Hindi and English. After editing:

    node tools/sync.mjs          # copies the Hindi text into the HTML
    node tools/sync.mjs --check  # fails if a text is missing in either language

`tools/flow-test.mjs` runs the whole request flow in a browser (56 checks). The
steps to run it are at the top of that file.

## Where the facts come from

Checked on 22 December 2026.

| Fact | Source |
| --- | --- |
| Magh Mela 2027 runs 15 January to 6 March | UP Tourism, via incredibleindia.gov.in/en/festivals-and-events/uttar-pradesh/magh-mela-2027 |
| The six bathing dates | drikpanchang.com festival pages for 2027; they match bhaktibharat.com/en/festival/magh-mela |
| Place descriptions | prayagraj.nic.in tourist-place pages; uptourism.gov.in/en/page/prayagraj-chitrakoot |
| Road distances (Varanasi 125, Chitrakoot 125, Ayodhya 167, Lucknow 204, Kanpur 205 km) and airport distance | uptourism.gov.in/en/page/prayagraj-chitrakoot |
| Bus stands | prayagraj.nic.in |
| 112, 1090 | uppolice.gov.in |
| 139 | pib.gov.in/PressReleasePage.aspx?PRID=1703201 |
| 1363 | tourism.gov.in tourist helpline notice |

Not confirmed, so not on the site: opening hours and entry fees, distances of
individual places from the station, and any Mela Authority helpline for 2027.
No official Mela Authority notice of the bathing dates was found; the site says
so next to the dates. Replace the note once the administration publishes them.

## Photographs

All from Wikimedia Commons under CC0, CC BY or CC BY-SA, cropped and resized.
Author, licence and source for each are on `credits.html` (data in
`js/credits.js`). Keep that page linked from the footer: the licences require
the credit.

## Things only the owner can confirm

- The site says the team checks identity and business documents before listing
  a partner (FAQ 3 and the partner section). Change the wording in
  `js/content.js` if that is not how partners are added.
- `privacy.html` describes how the team uses names and numbers. Read it and
  correct anything that does not match what the team does.
- The Hindi was written for this site, not translated by machine, but a second
  Hindi reader should go through it once.
