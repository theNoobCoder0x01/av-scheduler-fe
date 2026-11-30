import { PlaylistDocument, PlaylistTrack } from "../../../lib/playlists/types";

// sax is already in the lockfile; it is now a direct runtime dependency.
// This small boundary describes only the namespace-aware API used by this adapter.
interface XmlNode {
  local: string;
  uri: string;
  attributes: Record<string, { local: string; uri: string; value: string }>;
}
interface SaxParser {
  onerror: (error: Error) => void;
  ondoctype: () => void;
  onopentag: (node: XmlNode) => void;
  onclosetag: () => void;
  ontext: (text: string) => void;
  oncdata: (text: string) => void;
  write: (content: string) => SaxParser;
  close: () => void;
}
const sax: { parser: (strict: boolean, options: { xmlns: boolean; strictEntities: boolean }) => SaxParser } = require("sax");
const XSPF_NAMESPACE = "http://xspf.org/ns/0/";
const XML_NAMESPACE = "http://www.w3.org/XML/1998/namespace";

/** Strict XML parsing; vendor extensions are ignored and never interpreted as tracks. */
export function parseXspf(content: string, documentUri: string): PlaylistDocument {
  const document: PlaylistDocument = { tracks: [] };
  const stack: Array<{ name: string; base: string; text: string }> = [];
  let track: PlaylistTrack | undefined;
  let rootSeen = false;
  let trackListCount = 0;
  const parser = sax.parser(true, { xmlns: true, strictEntities: true });
  parser.onerror = error => { throw new Error(`Invalid XSPF XML: ${error.message}`); };
  parser.ondoctype = () => { throw new Error("XSPF document types and custom entities are not supported"); };
  parser.onopentag = node => {
    if (stack.length >= 64) throw new Error("XSPF nesting limit exceeded");
    let base = stack[stack.length - 1]?.base || documentUri;
    const xmlBase = Object.values(node.attributes).find(attribute => attribute.uri === XML_NAMESPACE && attribute.local === "base");
    if (xmlBase) base = new URL(xmlBase.value, base).href;
    const name = node.uri === XSPF_NAMESPACE ? node.local : "";
    if (stack.length === 0) {
      const version = node.attributes.version?.value;
      if (rootSeen || name !== "playlist" || (version !== "1" && version !== "0")) {
        throw new Error("Expected an XSPF playlist with namespace and version 0 or 1");
      }
      rootSeen = true;
    }
    if (stack.length === 1 && name === "trackList") trackListCount++;
    if (stack.length === 2 && stack[1].name === "trackList" && name === "track") track = { locations: [] };
    stack.push({ name, base, text: "" });
  };
  parser.ontext = text => { if (stack.length) stack[stack.length - 1].text += text; };
  parser.oncdata = parser.ontext;
  parser.onclosetag = () => {
    const element = stack.pop()!;
    const value = element.text.trim();
    if (stack.length === 1 && element.name === "title") document.title = value;
    if (track && stack.length === 3 && stack[2].name === "track") {
      if (element.name === "location" && value) {
        try { track.locations.push(new URL(value, element.base).href); } catch { /* An unusable alternative does not invalidate other tracks. */ }
      }
      if (element.name === "title") track.title = value;
      if (element.name === "creator") track.creator = value;
      if (element.name === "album") track.album = value;
      if (element.name === "duration" && /^\d+$/.test(value) && Number.isSafeInteger(Number(value))) track.duration = Number(value) / 1000;
    }
    if (track && stack.length === 2 && stack[1].name === "trackList" && element.name === "track") {
      document.tracks.push(track);
      track = undefined;
    }
  };
  parser.write(content.replace(/^\uFEFF/, "")).close();
  if (!rootSeen || trackListCount !== 1) throw new Error("XSPF must contain exactly one trackList");
  return document;
}
