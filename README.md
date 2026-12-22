# MeshShelf

**A digital shelf for your 3D printing models.**

Anyone who prints in 3D ends up with dozens of files scattered across their computer, with names that say nothing, like `thumb_screw_M20.STL` or `STL - Standard - Size L - V4.stl`. To find out what each one is, you have to open them one by one.

MeshShelf fixes that: it keeps all your models in one place, shows a picture of each one, and lets you spin the part in 3D right in your browser before sending it to print.

![MeshShelf gallery](midia/01_galeria.jpg)

## See it in action

![MeshShelf demo](midia/meshshelf_apresentacao.gif)

## What you can do

### See all your models at once
The home screen shows each model as a card with a picture, name, size and date. You recognize the part by how it looks, not by its file name.

### Find things fast
Type part of a name in the search box and the list filters instantly.

![Searching for "suporte"](midia/02_busca.jpg)

You can also show only one file type (`.STL` or `.3MF`).

![Filter showing only 3MF files](midia/03_filtro_3mf.jpg)

### Add a new model
Click **Add Model** and drag the file into the window. MeshShelf creates the picture of the part on its own, shows its measurements, and only asks for an easy-to-remember name. Drop several files at once to add them all to the same folder.

![Add model window](midia/07_adicionar_modelo.jpg)

### Inspect the part in 3D
When you open a model, you can rotate, zoom and move the part with your mouse, or with your finger on a phone. The screen also shows the real measurements in millimeters and a button to download the original file.

![3D viewer](midia/04_visualizador.jpg)

![Rotated part in the viewer](midia/05_rotacao.jpg)

**Wireframe** mode shows the part's "mesh", which helps you check that the file is well made before printing.

![Wireframe mode](midia/06_wireframe.jpg)

### Remember what worked
Click **Print Settings** in the viewer to save the slicer settings that gave you a good print: printer, material, nozzle, layer height, infill, supports and temperatures, plus your own notes and a link to the model's page. Next time you print it, the answer is right there.

### Keep the G-code that printed well
Click **G-code** in the viewer to keep the sliced files of your good prints next to the model. Drop a `.gcode` file and MeshShelf reads the slicer, material, layer height, print time and filament from it. Add the printer, the date and a note, then download it again whenever you want to reprint.

### Keep it tidy with folders
Make folders with **New folder**, then drag a model card onto a folder to move it (on a phone, tap the folder icon on the card). A folder only groups models: deleting it never deletes the models, they go back to "No folder".

### Check that it fits your printer
In the viewer, tap **Does it fit my printer?** and pick your printer. MeshShelf compares the part's measurements with the printer's build volume and tells you if it fits, fits lying on another side, or is too big. Your printer is remembered on each device.

### Choose the picture
In the viewer, turn the part to the angle you like and tap the camera button to use it as the thumbnail, or pick a photo of the printed part.

### Back up everything
At the bottom of the gallery, **Backup & restore** downloads one `.zip` with all your models, G-codes, folders, settings and costs. To bring it back, choose the same file there: it replaces the library, and the one you had is kept in a separate folder on the server.

### Light or dark
The sun/moon button at the top switches between the dark and light themes. MeshShelf remembers your choice on each device.

## Your files stay with you

MeshShelf runs on your own computer. Nothing goes to the cloud and you don't need an account. Once it's on, any device in your home (like the phone next to your printer) can open the library in a browser.

> ⚠️ There is no password: anyone on your network can view, add and delete models. Only use it on networks you trust.

## How to turn it on

On the computer that will store the models (Linux, with Python 3 and Node.js 20 or newer installed):

```bash
./start.sh -d          # start in the background
./service.sh restart   # restart
./service.sh stop      # stop
```

The address to open in your browser is shown on screen when it starts.

---

Technical details (architecture, API, storage rules): [TECHNICAL.md](TECHNICAL.md).
