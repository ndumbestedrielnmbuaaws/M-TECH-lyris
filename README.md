# M TECH Lyrics 0.30.0 (controller 000.30)

New in 0.30.0: **a larger reference** above Bible verses on a full-screen theme (MARK 16:18 KJV): 60 pixels high with
Mark 16:18 on a 1080p screen (25 before 0.29.0), never under 37, so it is read from the back of the church too.

## 0.29.0

 **bigger verses, for the back of the church**. On a full-screen Bible theme the verses now grow to fill
the screen: up to about twice the size of before (a verse like Mark 16:18 goes from 78 to 143 pixels high on a 1080p
screen), and the reference above them grows with them. Long verses still shrink to fit, as before. Songs and lower
thirds keep their size. The theme's **Size** (Themes > ⚙ Configure > Text) still makes everything larger or smaller.

## 0.28.0

 **History has Clear** in ✝ BIBLE (press it twice), like Program and Heard. And **uninstalling M TECH
Lyrics removes everything it kept** on this computer (`%APPDATA%\M TECH Lyrics`: settings, songs, hymn book, history,
the Bibles and speech models downloaded, the backgrounds), so installing it again starts fresh. Export songs and hymns
first (⬇ Export) to keep them. Installing a new version over the old one is not an uninstall: everything stays.

## 0.27.0

 **the verses heard, for a whole service**. FIND VERSES keeps up to 200 verses (it was 60). In ✝ BIBLE,
**Heard** is taller while it is open (about 6 verses in view) and has, like Program, **▲ ▼** to go up and down the list
(each verse opens in the verses, ready for ▶ Show or Enter), **✕** to delete the verse chosen (one heard by mistake: it
is not listed again for two minutes) and **Clear** (press it twice) to delete them all. In VERSES HEARD beside the
preview, each verse has a small **✕** too.

## 0.26.0

 **📚 Bibles**, like BibleShow's Options > Bibles. In ✝ BIBLE, the **📚 Bibles…** button (beside
"Bible versions") opens the list of every free Bible: **Scripture language** (*** = all languages), a search box, and
for each Bible its language, abbreviation and name, with **Install** (it shows the download, and Stop) or **Remove**.
Besides the getBible versions there are now the Bibles of **eBible.org** (Bible societies, Wycliffe, Biblica's open
versions…): about 1,350 more, in more than 1,100 languages, among them Arabic (Van Dyck, New Arabic Version), Hausa,
Igbo, Yoruba, Lingala, Twi, Ewe, Swahili, Amharic and Hebrew. Click a Bible to see what it is and its copyright.
Installed Bibles appear in **Bible versions**, by language: tick them to show them (up to 4 together, as before).
Arabic and Hebrew lines read right to left in the controller too. The copyrighted versions that BibleShow sells or
licenses (NIV, Good News…) are still not included.

## 0.25.0

**✝ FIND VERSES changes the version when one is named**. "Read it in the King James", "the World
English Bible", "Basic English", "Louis Segond", "Reina Valera"…: that version becomes version 1 in ✝ BIBLE, the verse
on screen changes to it at once, and VERSES HEARD follows it. A version this computer does not have yet is downloaded
first (a few seconds). The copyrighted versions (NIV, Good News, New King James, ESV, NLT…) are not among the free
Bibles of getBible, so they cannot be shown; when one is named, the program says so once.

## 0.24.0

**✝ FIND VERSES hears references**. Besides the verses people quote, a verse named aloud goes into
VERSES HEARD: "John 3:16", "John chapter 3 verse 16", "First Corinthians 13 verses 4 to 7", "Romans 8 28", "Psalm 23",
"Jean chapitre 3 verset 16", "Johannes 3 Vers 16 bis 18", "Yohana sura ya 3 mstari wa 16". Book names work in the
languages of SETTINGS > LANGUAGE; numbers said as words work in English ("John three sixteen"). A click puts the verse
on screen, as before. It searches the version chosen in ✝ BIBLE.

New in 0.23.0: **online SPEECH TO TEXT**, more accurate and quicker. In the SPEECH TO TEXT panel,
**Engine > Online (more accurate)** is the default: the program opens a small Google Chrome or Microsoft Edge window
("M TECH Lyrics · Online speech to text") whose online speech service writes the words, and sends them back to the
program. It listens to the input chosen in AUDIO INPUT. It needs internet and Chrome or Edge (Edge comes with
Windows). The first time, click **Allow** in that window so it may use the microphone; keep it open while you listen
(it can be minimised). If the internet drops, it says so and carries on by itself when the connection is back.
**Engine > This computer (offline)** is the earlier way, with the speech models below. MIC ON and FIND VERSES use the
engine chosen here.

New: **🎤 SPEECH TO TEXT**. Press the button in the ON AIR bar, then START, and speak: the words are written in the
controller as people talk. Tick **SHOW ON SCREEN** to send them live to the output screens (NDI, display window,
broadcast software), on 1, 2 or 3 lines. The words can be copied, saved as a text file, or opened in + Add to keep
them as a song.

- Online (the default, 0.23.0): Chrome or Edge writes the words; see above.
- **This computer (offline)**: the words are recognised **on this computer** (Vosk, free, private). Each language is downloaded
  once, about 40 MB, the first time it is used (internet needed only then). The models are kept in
  `%APPDATA%\M TECH Lyrics\Speech models`.
- On the website (Chrome or Edge) the browser's own speech service writes the words; it needs internet.
- Languages: English, French, Spanish, Italian, Portuguese, German, Dutch, Polish, Russian, Turkish, Hindi, Chinese.
- Putting a song part on screen, CLEAR SCREEN (B) or another controller taking the screen turns SHOW ON SCREEN off.
  The words leave the screen after 7 seconds without speech, and when you press STOP.

Also new: **✝ BIBLE** (next to 📖 HYMNS) opens the Bible screen, laid out like BibleShow:

- **Reference**: tick up to 4 Bible versions (they go on screen together, side by side or one under the other), the
  books, chapter and verse, ◀ Chapter ▶, and a box for a reference: John 3:16, jn 3 16-18, Psaume 23 (book names
  work in English, French, Italian, Spanish, Portuguese, German, Dutch and Swahili).
- **Browser**: the chapter. Click a verse to choose it (yellow), Shift + click for several (up to 10 together, with
  their numbers in front). ▶ or Enter or a double-click puts it on screen; + adds it to the Program.
- **Control**: Preview (the Monitor shows the verses chosen before they go on), ▲ ▼ the verses before or after,
  Show, Hide. Keys: ↑ ↓ choose, Shift + ↑ ↓ several, Enter show, ← → before / after, B clear.
- **Monitor**: exactly what the outputs show. **Background**: a colour wash, a picture or a video (from this computer,
  or a link), darkened as you like, behind the text on every output; also in 🎨 STYLE.
- **Program** (verses prepared, kept), **Search** (words from a verse), **Heard** (verses found by FIND VERSES), **History**.

All the free versions of getBible (getbible.net) and eBible.org can be chosen (📚 Bibles); each is downloaded once, then works without internet
(program: `%APPDATA%\M TECH Lyrics\Bibles`; website: the browser's cache). Pictures and videos chosen in the program
are copied to `%APPDATA%\M TECH Lyrics\Backgrounds`.

**🎙 MIC ON/OFF** and **✝ FIND VERSES** (bottom right): the microphone writes what is said straight onto the screen, or
listens for Bible verses people quote and lists them ("In the beginning was the Word" → John 1:1).

**🎙 AUDIO INPUT** (bottom right, and ⚙ SETTINGS > AUDIO INPUT) lists every audio input with a level bar, also the
ones Windows switched off or that have nothing plugged in.

## Files changed since 0.18.0

| File | Change |
| --- | --- |
| `online.js` | new in 0.23.0: online SPEECH TO TEXT, finds Chrome or Edge, opens its small listening window and passes its words to the controller |
| `app/listen.html` | new in 0.23.0: the listening page that Chrome or Edge opens (its online speech service, the chosen input, back to the program) |
| `app/index.html`, `app/live.html` | the website's 000.21 pages plus SPEECH TO TEXT, the Bible screen and backgrounds (now 000.22); the output shows "live words", several versions and the background |
| `speech.js` | new: downloads the speech models (alphacephei.com) with progress, cancel |
| `bible.js` | downloads the Bible versions (getBible, and eBible.org's USFX files) and keeps them for use without internet |
| `app/speech/` | new: Vosk for the browser (vosk-browser 0.0.8, Apache 2.0) and the microphone tap |
| `media.js` | new: keeps the background pictures and videos chosen in the program |
| `server.js` | serves `/speech/…`, the downloaded models, `/media/…` (the backgrounds, with seeking for videos), and `/listen.html` with its link `/speech/link` (0.23.0) |
| `main.js`, `preload.js` | `window.mtechApp.speech` (models, download, cancel, remove, microphone on Mac, and `online`: which browser, start, stop, words) and `window.mtechApp.media` (choose, list, remove backgrounds) |

`package.json` here has the build settings (rebuilt to match the installed program: appId `inc.mtech.lyrics`,
NSIS installer, NDI files unpacked). Compare them with your own project if you have one.

## Build the Windows installer

```
npm install
npm run dist
```

The installer appears in `dist\`. Run it on any computer; it updates an installed M TECH Lyrics.

## GitHub

Pushing to `main` builds the Windows installer (`.github/workflows/main.yml`): it is on the repository's
**Releases > Latest build** page. The workflow also publishes `app/index.html` and `app/live.html` with GitHub Pages,
which works only when the repository is public (or on a paid GitHub plan). Reload the output page in your broadcast
software after an update.
