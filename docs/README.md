# Hard drive early warning: the web app

A web page that shows, day by day, which hard drives of the Backblaze fleet a technician should check first,
according to the model of the project
[Predicting hard-drive failures with Backblaze Drive Stats](../README.md). It is in English and Spanish.

💽 **[Open it online](https://helena-alcolea.github.io/backblaze-hdd-failure-prediction/)**

It is a static page, published with GitHub Pages: HTML, CSS and JavaScript written by hand, with no server and no
external libraries. The browser downloads small data files and draws the list, the details and the chart itself,
so the page opens at once and never falls asleep. It shows the same as the first version of the app, made with
Streamlit, which is in [`streamlit_dashboard_github/`](../streamlit_dashboard_github/README.md) and is still online
on [Streamlit Community Cloud](https://backblaze-hdd-failure-prediction.streamlit.app/).

## What you see

- **A day, as if it were today.** Pick any day between 1 July 2025 and 15 June 2026 with the date box or the
  arrows next to it; the model was not trained on these months. The page opens on 1 January 2026.
- **The hard drives that enter the alert list that day**, ordered by their risk score. A drive enters the list
  on the first day its risk score crosses the alert line; after that it counts as reviewed and does not appear
  again.
- **One drive in detail.** Click a row of the list to see the drive's model, capacity and age, why it entered
  the list and its risk score day by day.
- **Why it entered the list:** the ten facts that weigh most in its risk score, computed with SHAP. In pink, what
  raises it; in blue, what lowers it.
- **Show what happened next:** a switch that reveals whether the drive really failed afterwards, and when. It is
  what the technician could not know that day.
- **The ⓘ icons** explain each part of the screen.

## How to read the risk score

The risk score goes from 0 to 1: the higher it is, the higher the risk that the drive fails in the next 15 days.
It ranks the drives, but it is not a probability. The alert line, 0.834, was fixed on the validation period
(July – December 2025): with it, the model detects as many failures as the rule a technician would use today,
based on five S.M.A.R.T. attributes, with 55 % fewer false alarms.

## Open it on your computer

The page reads its data files, so the browser needs a small local web server: opening `index.html` directly does
not work. With Python, from the root of the repository:

```bash
python -m http.server 8000 --bind 127.0.0.1 --directory docs
```

Then open http://localhost:8000.

## What is in this folder

| File | What it is |
|---|---|
| `index.html` | The page |
| `style.css` | Its colours, font and layout |
| `app.js` | What the page does: it downloads the data and draws the list, the drive's details, why it is on the list and its risk score day by day |
| `texts.js` | Its texts in both languages, the readable names of the model's variables and how each language writes numbers and dates |
| `data/meta.json` | The alert line, the days the page covers and the number of new alerts of each day |
| `data/months/` | One file per month with the alerts of each day, ordered by risk score: each drive's details, its ten weights (SHAP) and its daily risk score |
| `fonts/` | The font, Source Sans 3 |
| `preview.jpg` | The picture shown when the page's link is shared, for example on LinkedIn: the header and the daily risk score of a real drive |
| `static/` | The header photo, and the credits of the photo and the font |

## Where the data come from

The files in `data/` hold the same as the tables of the Streamlit app
([`streamlit_dashboard_github/app_data/`](../streamlit_dashboard_github/app_data/)), with each day's list already
ordered and the ten weights of each alert already computed, so the page only has to draw them. The page needs
nothing else: neither the model nor the Backblaze data.

## Credits

Data: [Backblaze Drive Stats](https://www.backblaze.com/cloud-storage/resources/hard-drive-test-data). Header
photo: a Backblaze Storage Pod by ChrisDag, licensed under CC BY 2.0, also used in `preview.jpg`. Font: Source Sans 3
by Adobe, under the SIL Open Font License. See [`static/CREDITS.md`](static/CREDITS.md).
