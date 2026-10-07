// Machine-readable AI-generation marking for the EU AI Act, Article 50(2). See wiki/ai-act.md.

const escapeXml = (text) => String(text).replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);

// XMP packet for the PNG "XML:com.adobe.xmp" chunk. IPTC's digital source type
// "trainedAlgorithmicMedia" is the standard flag for images made by a generative model.
export function aiXmp({ model, created }) {
    const when = new Date(created).toISOString();
    return `<?xpacket begin="\u{FEFF}" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
    xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/"
    xmlns:dc="http://purl.org/dc/elements/1.1/"
    xmlns:xmp="http://ns.adobe.com/xap/1.0/"
    Iptc4xmpExt:DigitalSourceType="http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia"
    Iptc4xmpExt:AISystemUsed="${escapeXml(model)}"
    xmp:CreatorTool="Brulion (brulion.si)"
    xmp:CreateDate="${when}">
   <dc:description><rdf:Alt><rdf:li xml:lang="x-default">AI-generated image</rdf:li></rdf:Alt></dc:description>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;
}
