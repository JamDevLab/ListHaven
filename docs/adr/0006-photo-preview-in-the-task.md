# A photo's preview is part of the task, the large photo is a file

A task stores an id and a small JPEG preview (`attrs.photo`), which sync like any other field. So every device shows the photo at once and offline, and older app versions pass it on unharmed. The large photo is a file on the server under a name the server makes. It is found by list and id together, and only members of the list get it, so writing a foreign photo's id into one's own task gives nothing.

The app draws every picture anew before it is stored, which drops the place it was taken and anything hidden in the file. The server does not rely on that: it checks type, size and dimensions and always serves the file as `image/jpeg`, but it never decodes a picture, because decoders are where harmful files do damage. The cost is about 5 KB more in each task that has a photo.

**Considered options:** previews as files too: smaller tasks, but a request per task and no preview offline until each was loaded. Photos inside the database: one file to back up, but it grows by gigabytes and every backup copies all of it.
