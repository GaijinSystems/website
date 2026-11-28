/* gaijin.systems: welcome, about, the presentation and the letter. */
Phosphor.content(String.raw`

== welcome ==
welcome to gaijin.systems.
~ the terminal's own controls are under set-up.
~

== about ==
this terminal is the property of gaijin systems.
it is always {year} in here.
~ (placeholder - edit the about section)

# The presentation: what the page shows first, at each start and after the power button's restart (live/present.js;
# not with ?machine= in the address, nor on the teletype, nor on a wrecked machine). At the first start its lines but the
# bottom line become the file /usr/guest/presentation (root's), which is what the screen then shows: root may edit it or remove it
# (removed or empty: no presentation). One line each; blank lines between lines are kept (leading and trailing ones go); every line in the file is centred. A line that starts with
#   |      is centred on the glass (the file's lines are anyway)
#   _      goes on the glass's bottom line (at the left; _ | centres it there); it stays here, not in the file
# and after that it is a line as in any section (~ dims it, -> url makes it a link). A line {mail rows} (or | {mail rows})
# stands for the letter's project rows below, links and all. The block sits a little above the middle, a line below the top at
# least. Ctrl-C, Delete or Backspace (on a phone the ^C key) goes on to the shell, logged in.
== presentation ==
| welcome to gaijin.systems.
| this is a workshop of adventure, tinkering, and low cunning.


| ~ tap or click a title to visit.
| {mail rows}
_ | ~ this screen is only the beginning.

# The letter (mail). One line per paragraph: the glass wraps it.
# Project list: every active project, released or not, newest first; unreleased at the top.
# Retired or discontinued projects move to the attic file (site/home.js).
# Rows are 41 columns: pad with spaces so the status/date ends at column 41
# (the ~~ marks do not count, and {year} counts as four digits). On a screen too narrow
# for that, the first run of spaces in each row shrinks (down to 2) to fit.
== mail ==
welcome to gaijin.systems!

this is a workshop of adventure, tinkering, and low cunning.
~ tap or click a title to visit.

opencloud sid player           2026-11-17 -> https://github.com/GaijinSystems/opencloud-sidplayer
opencloud radio                2026-11-15 -> https://github.com/GaijinSystems/opencloud-radio
opencloud comic reader         2026-11-14 -> https://github.com/GaijinSystems/opencloud-comicreader
account register               2026-11-12 -> https://github.com/GaijinSystems/account-register
phosphor-9                     2026-11-01 -> https://github.com/GaijinSystems/phosphor

~ no terminal should be without one!

to reach the operator, write to:
{email} -> mailto:{email}
~

`);
