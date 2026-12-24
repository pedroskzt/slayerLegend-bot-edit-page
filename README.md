# Slayer Legend Command Editor

A static page to edit the Slayer Legend bot's commands. It has no login and no server: it opens a file, and saves a file.

1. An admin runs `/slayer export` in Discord and shares the file.
2. Open the file on the page, edit the commands and download the result.
3. An admin runs `/slayer import` with the new file.

## Development

Open `index.html` in a browser. There is nothing to build or install.

Run the tests with `node --test`.
