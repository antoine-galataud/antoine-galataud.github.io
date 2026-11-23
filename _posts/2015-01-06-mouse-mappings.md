---
layout: post
title:  "Binding mouse buttons on Linux"
date:   2015-01-06 19:00:00
categories: linux hardware X11
comments: true
published: false
---

## Context

Just bought a [Logitech M560](http://www.logitech.com/en-hk/product/wireless-mouse-m560), without reading the back of the package, without paying attention to the *Designed for Windows 8*, and of course I didn't google to find if other people were having troubles configuring it.

Actually, this bluetooth device is recognized and works very well out of the box. But when it comes to mouse buttons mappings, it's a different story. First, this mouse doesn't have a middle-click button, although the wheel looks standard. But when clicking on it, you realize that it's just mechanical and has no mapping behind.
The button just below is also a trap: it's a two states button, so you can't map it a to an action or a key.
Then you have the side up and side down buttons, which are respectively mapped to the unity launcher shortcut (Ubuntu) and nothing.

Here is how I got copy and paste in terminal and other X11 applications working, as well as another shortcut to launch a terminal.
Note: it doesn't help for pasting selected text (different buffer in X11, can be accessed with tools like xclip or xsel, but needs to be redirected to the correct output). 

## Pre-requisites

Here are the dependencies to install

~~~bash
sudo apt-get install compizconfig-settings-manager xbindkeys xdotool xautomation
~~~

First of all, we need to remove binding between "side up" and launcher, because it creates conflict with xbindkeys: it will complain that another program is listening to mouse clicks and will not be able to bind "side up" nor "side down" buttons.

Once compiz config manager is installed, open the launcher, search for *CompizConfig Settings Manager*, and start it.<br>
Go to *All -> Ubuntu Unity Plugin -> Launcher (tab)* and edit the key of the first line *Key to show the Dash, Launcher and Help Overlay*. By default, it's mapped to the *Super* key (a.k.a windows key), and so is the "side up". 
Just use key combination to associate it to something like *Super + o* so a "side up" click will have no effect anymore.

## Binding keys

Now we can map the buttons to the actions we want.

Here are my current mappings: 

* wheel left: copy (ctrl+shift+c in terminal / ctrl+c otherwise)
* wheel right: paste (ctrl+shift+v in terminal / ctrl+v otherwise)
* side down: open gnome terminal
* side up: nothing for now

First, create a default configuration file for xbindkeys using:

~~~bash
xbindkeys -d > ~/.xindkeysrc
~~~

To find what keys or combination of keys are associated with each button, you can use *xbindkeys -k*, which gives this information. Repeat for each button to map.
Here is a sample output for side down button:

~~~bash
xbindkeys -k
Press combination of keys or/and click under the window.
You can use one of the two lines after "NoCommand"
in $HOME/.xbindkeysrc to bind a key.
"(Scheme function)"
    m:0x50 + c:134
    Mod2+Mod4 + d
~~~

Now we can associate a command to each key. 

Edit *~/.xindkeysrc*, and add your mappings. Here are mines:

~~~bash
#wheel left
"/home/antoine/keycp.sh copy"
        b:8
#wheel right
"/home/antoine/keycp.sh paste"
        b:9
#side down
"gnome-terminal"
        Mod2+Mod4 + d
~~~

And now the script that will trigger the actions (keycp.sh):

~~~bash
#!/bin/bash

wid=$(xdotool getactivewindow)
wClass=$(xprop -id $wid WM_CLASS | cut -d\" -f2)
action=$1

if [ "$wClass" == "gnome-terminal" ]
then
  if [ "$action" == "copy" ]
  then
    xte 'keydown Control_L' 'keydown Shift_L' 'key c' 'keyup Shift_L' 'keyup Control_L'
  else
    xte 'keydown Control_L' 'keydown Shift_L' 'key v' 'keyup Shift_L' 'keyup Control_L'
  fi
else
  if [ "$action" == "copy" ]
  then
    xte 'keydown Control_L' 'key c' 'keyup Control_L'
  else
    xte 'keydown Control_L' 'key v' 'keyup Control_L'
  fi
fi
~~~

You can test your configuration with 

~~~bash
xbindkeys -n -v
~~~

Remember to use killall on this process each time you change your configuration. 
Last step: make this permanent. Just call 

~~~bash
xbindkeys_autostart
~~~




