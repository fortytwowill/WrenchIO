# 0009. Three languages with i18next

Status: accepted by the owner, 2026-12-22.

`en-CA`, `fr-CA` and `es-419`, with i18next as in iCTRL; the codes are Intl tags so dates, numbers and
money follow them. The other languages the Java e-mails had are dropped; their users see English. The
choice is saved on the device and sent as `x-locale`. E-mails and notifications use the recipient's
language.
