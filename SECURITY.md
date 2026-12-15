# Security

Please report a vulnerability by e-mail to **kontakt@codeloom.pl**, not in a public issue. Say
which file, page or URL is affected, how to reproduce it and what it lets an attacker do. You will
get a reply with what happens next. Reports about the brulion.si deployment go to the same
address.

Worth reporting here, for example:

- a model file, catalogue entry, image dropped on the page, URL or WebMCP call that runs script
  in the page or reads another site's data;
- a catalogue download that is used although its SHA-256 doesn't match;
- an image that leaves the gallery without its AI marking (Content Credentials, TrustMark, XMP);
- diagnostics that send something the README says they don't: a prompt, a file name or path, or
  the address of a custom model;
- `tools/serve.py` serving a file outside the page files and the engine folder, or answering
  another host.

Bugs in the libraries the page runs belong to their projects:
[stable-diffusion.cpp](https://github.com/leejet/stable-diffusion.cpp),
[ggml](https://github.com/ggml-org/ggml),
[ONNX Runtime](https://github.com/microsoft/onnxruntime),
[c2pa-js](https://github.com/contentauth/c2pa-js) and
[TrustMark](https://github.com/adobe/trustmark).
