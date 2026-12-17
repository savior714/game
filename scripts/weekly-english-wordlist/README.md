# English word list

`words_alpha.txt` — 370,105 lowercase English dictionary words.
Source: dwyl/english-words, `words_alpha.txt`, MIT License.
https://github.com/dwyl/english-words

Used by `scripts/register-weekly-english-set.mjs` as the spelling gate reference:
weekly answers not present here are treated as possible OCR typos (for example
`teliport` for `teleport`) and blocked until a human guardian explicitly confirms
the spelling. Proper nouns and intentional coinages pass through that confirmation.
