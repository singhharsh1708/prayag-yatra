# Prayag Yatra

A one-page site where visitors to Prayagraj ask for the price of a stay, cab,
bike or bus. The request is written out as a WhatsApp message that the visitor
sends to the booking desk. There is no server and no database.

Preview: https://singhharsh1708.github.io/prayag-yatra/

`original/index.html` is the first version, kept for reference.

## Before it goes live

Open `js/config.js` and fill in:

| Setting | What to put |
| --- | --- |
| `whatsapp` | Booking desk WhatsApp number, country code first, digits only: `919876543210` |
| `phone` | Number for the Call buttons: `+919876543210` |
| `deskName` | Who runs the desk, shown in the footer: `Prayag Yatra, Civil Lines, Prayagraj` |
| `hours` | When the desk answers, shown in the footer: `7 am to 10 pm` |
| `defaultLang` | `hi` or `en` |
| `look` | `sangam` (chosen), `mela` or `ota` |

While `whatsapp` is empty the site is a preview: WhatsApp still opens with the
message written out, but the visitor has to pick the contact. A yellow notice
on the request card and above the button says so, the FAQ says so, and the
pages carry `noindex` so search engines stay away.

After setting the number, run `node tools/sync.mjs`. It switches the pages to
`index,follow`. `node tools/sync.mjs --check --live` fails until a valid number
is set; run it before pointing real visitors at the site.

## Run it

    python3 -m http.server 4173 --bind 127.0.0.1

Then open http://127.0.0.1:4173/. Add `?pick=1` to switch between the three
looks, `?look=mela` or `?lang=en` to open one directly.

## Publishing

Every push to `main` that touches the site runs `.github/workflows/pages.yml`,
which checks the texts and publishes `index.html`, `privacy.html`,
`credits.html`, `favicon.svg`, `css/`, `js/` and `img/` to GitHub Pages.

GitHub's terms do not allow Pages to host a site that runs a business. Use the
Pages address as a preview. For the real site use a host whose plan allows
commercial use; the files work unchanged anywhere that serves static files.
`vercel.json` has the security headers and image caching for Vercel, and
`.vercelignore` keeps `original/` and `tools/` off it. If the address changes,
update the two `og:` addresses at the top of `index.html`.

## Changing words or facts

Every word and fact is in `js/content.js`, in Hindi and English. After editing:

    node tools/sync.mjs          # copies the Hindi text and photo credits into the HTML
    node tools/sync.mjs --check  # fails if a text is missing in either language

`tools/flow-test.mjs` runs the whole site in a browser: the request flow, 24
phone layouts with every service, typed dates, pasted numbers, blocked
pop-ups, damaged storage, older browsers, midnight and the mela dates. The steps to run it are at the top of that file.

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
the dates come from the panchang. Replace that note once the administration
publishes them.

## Photographs

All from Wikimedia Commons under CC0, CC BY or CC BY-SA, cropped and resized.
Author, licence and source for each are on `credits.html` (data in
`js/credits.js`). Keep that page linked from the footer: the licences require
the credit.

## Things only the owner can decide

- The site makes no claim that hotels or operators are checked, because nobody
  has confirmed how partners are added. If the desk does check documents, say
  exactly what is checked in FAQ 3 (`faq.3.q`, `faq.3.a` in `js/content.js`).
- `privacy.html` describes what the site itself does. It says nothing about how
  the desk keeps or shares the names and numbers it receives on WhatsApp. Add
  that once it is decided.
- The Hindi was written for this site and reviewed once, not machine
  translated. A second Hindi reader from the area should still go through it.
- Nobody has yet sent a real request from an iPhone, an Android phone and the
  in-app browsers of WhatsApp, Facebook and Instagram. Do that once before
  launch; the automated test cannot.
