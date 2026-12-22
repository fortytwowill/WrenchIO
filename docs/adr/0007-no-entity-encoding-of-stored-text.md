# 0007. Strip markup, do not entity-encode

Status: accepted, 2026-12-22.

The Java server ran text through jsoup, which also stored `&` as `&amp;`, and users saw it that way.
WrenchIO removes markup and keeps the characters typed. Every output escapes: React, mail templates and
the PDF renderer. Text already stored encoded is left as it is.
