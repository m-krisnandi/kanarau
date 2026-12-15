# English course sources (TOEIC 1–3, IELTS 1–3)

Source files for `V27__english_toeic_and_ielts_curriculum.sql`. Edit these, then run
`python3 tools/curriculum/generate_english_migration.py` (add `--check` to validate only).
Once V27 is applied in production, changes must go into a new migration, not V27.

Exam structure follows the public descriptions of each test:

- TOEIC Listening & Reading (Parts 1–7): ETS, https://www.ets.org/toeic/test-takers/about/listening-reading.html
- IELTS test format and band descriptors: British Council / IDP / Cambridge,
  https://takeielts.britishcouncil.org/take-ielts/test-format and
  https://www.cambridgeenglish.org/exams-and-tests/ielts/test-format/

Word selection was checked against these frequency lists (used for selection only):

- Browne, C. & Culligan, B. *The TOEIC Service List (TSL)*, version 1.2.
- Browne, C., Culligan, B. & Phillips, J. *The New Academic Word List (NAWL)*, version 1.2.

  Both are licensed CC BY-SA 4.0 and available at https://www.newgeneralservicelist.com

Definitions, translations (id/my), exam notes and example sentences are original. No official
test items are reproduced. The Burmese text should be reviewed by a native speaker.
