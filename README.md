# Parambu Wars: Kerala jetpack shooter (Three.js, no game engine)

## Run
    npm install
    npm start          # http://localhost:8080  (PORT=9000 npm start to change)

The server prints your LAN address. Friends on the same Wi-Fi (and phones) open `http://<your-ip>:8080`.
Play online over the internet: deploy this folder to Render / Railway / Fly (start command `npm start`) and share the URL.
A room invite link looks like `https://yoursite/?room=ABCD`.

## Features
- Menu: Play Solo, Create Room, Join Room (code or room list), Customise, How to play
- 2 maps: Kerala Islands and Militia Arena (original multi-tier 3D platform arena)
- 15 characters (Kerala folks + 5 helmeted troopers), colour swatches, live 3D preview, name
- Up to 8 players per room plus 0-6 bots, match time and bot skill, host starts the match
- 3 weapons, coconut bombs, smoke pots, pickups, jetpack, minimap, kill feed, Malayalam callouts, music + SFX
- Phone controls (joystick, look-pad, buttons), fullscreen + landscape lock, graphics button (Auto/Low/Medium/High, Auto adapts resolution to your frame rate)

## Controls (PC)
WASD move, Space jump / hold for jetpack, mouse aim, click fire, R reload, 1-3 or Q weapons, hold G + release = grenade, T grenade type, M mute, Esc pause.

## Notes
The room host's browser runs bots, pickups and the match clock. If the host leaves, the room closes.
