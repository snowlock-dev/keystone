# keystone

[![Firebase](https://img.shields.io/badge/firebase-0d1117?style=for-the-badge&logo=firebase&logoColor=039BE5&color=0d1117)](https://firebase.google.com/)
[![Deployment](https://img.shields.io/website?url=https%3A%2F%2Fkeystone-snowlock.web.app&style=for-the-badge&labelColor=0d1117&up_message=Online&up_color=238636&down_message=Offline&down_color=da3633)](https://keystone-snowlock.web.app)


![image](assets/image.png)

Keystone is my attempt at a private, local workspace website.

It tries to combine all of the features I love from different productivity
apps and websites, while also allowing easy backups and a seamless experience.

It was built to bring together task management,  notes, and analytics into one website.

> [!NOTE]
> ABOUT AI USAGE:
>
> A lot of code was AI-assisted and generated.
> I have done my best to test them out, but I cannot
> guarentee a bug-free experience.

> [!IMPORTANT]
>
> Since Keystone is made for my own needs, feature 
> updates coudl break older backups. If you want to use this project
> I recommend making a fork (backward compatibility
> for legacy data isn't guarenteed!)


## Usage

1. Using the web version: [Keystone](https://keystone-snowlock.web.app)
2. Locally: Clone the repo and start a http server (`python -m http.server 8000`). 
Then visit it on any browser (`localhost:8000`)

## Privacy & Data

Keystone is local-first. Everything you enter (tasks, notes, tests, errors, and
your deadline) is stored only in your browser's `localStorage` under the key
`keystone`. There is no backend, account system, analytics, or telemetry, and
nothing is sent to a server.

- Clearing your browser's site data, or switching browsers/devices, will remove
  access to your data. Use the JSON export/import buttons to back it up or move
  it.
- JSON backups are written in plaintext and contain all of your data (including
  notes and error logs). Store and share them carefully.
- The hosted site only serves the app's runtime files; documentation and audit
  files are excluded from deployment.

## Keyboard Shortcuts
1. `Ctrl/Cmd + K`: Opens Global Search
2. `Alt + 1-5`: Jumping between sections
3. `← & →`: Moving through months in calendar & days in taskflow
4. `/`: Focuses the task input in TaskFlow
5. `Esc`: Closes modals or kicks you out of Zen Mode

## Todo

- [x] Add daily repeated tasks to taskflow, pinned to the top
- [x] Add exports for errors into pdf's 
- [x] Add rendering symbol replacement for errors, and in exports (i.e, pi turns into π, etc) <- to find list of all replacements look at assets/replacement.md

## Credits

* `assets/wallpaper.jpg`(Default Wallpaper) from: [Wallhaven](https://wallhaven.cc/w/nm6o2k)

* `assets/ph-fill` / `assets/ph-regular`: [Phosphor Icons](https://phosphoricons.com/)
