# Word Bomb (single player)

Open `index.html` in a modern browser. No build step and no server needed.

| File | What it holds |
|---|---|
| `js/game.js` | game rules, timer, levels (no DOM) |
| `js/tasks.js` | task types per tier, seconds per level (50, -3 per level, floor 15) |
| `js/board.js` | letter board generator, shared with online mode |
| `js/checker.js` | word checking and letter rules (no DOM) |
| `js/supplement.js` | hand-added words |
| `js/data/words.js` | generated dictionary (do not edit) |
| `js/ai.js` | optional AI backup, claude.ai only |
| `js/ui.js`, `index.html`, `style.css` | screens and design |
| `tools/test.js` | `node tools/test.js` |
| `tools/build_dictionary.py` | rebuilds the dictionary from Hspell 1.4 |

## License
The dictionary comes from Hspell 1.4, Copyright (C) 2000-2017 Nadav Har'El and Dan Kenigsberg,
AGPL-3.0 (`LICENSE.txt`). A published game that includes it has to be offered under the same license,
with its source available.

## Online mode (two players)

Needs the game server; opening `index.html` as a file gives single player only.

    npm install
    npm start          # http://localhost:3000
    npm test

| File | What it holds |
|---|---|
| `server/server.js` | web server, WebSocket rooms, the authoritative timers |
| `server/room.js` | turns, hearts, countdown (`START_SECONDS`, `MIN_SECONDS`, `LIVES`, `COUNTDOWN_MS`) |
| `server/board.js` | loads `js/board.js` (`BOARD_SIZE`, `MIN_ANSWERS`) |
| `server/words.js` | loads the same checker and dictionary as single player |
| `online.html`, `online/` | online screens |

### Putting it on the internet (Render)
1. Create a public GitHub repository and upload the contents of this folder.
2. In render.com choose New > Blueprint and connect the repository (`render.yaml` is read automatically).
3. Open the address Render gives you, press the online button, and send your friend the room link.

Rooms are kept in memory: run a single instance. A restart or redeploy ends open matches.
