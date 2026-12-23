-- Books: a chapter is a normal item that knows its book. Everything about the book itself (progress, time left,
-- finished or not) is counted from its chapters, so there is no second place that can go out of step.
alter table items add column if not exists book text not null default '';
alter table items add column if not exists book_author text not null default '';
alter table items add column if not exists chapter text not null default '';
alter table items add column if not exists chapter_no integer not null default 0;
create index if not exists items_book on items (book, chapter_no) where book <> '' and removed_at is null;

-- The first 2 books on the shelf were saved as loose chapters.
update items i set book = v.book, book_author = v.author, chapter_no = v.n, chapter = v.chapter
from (values
  ('made-to-stick-introduction-what-sticks-6895', 'Made to Stick', 'Chip and Dan Heath', 1, 'Introduction: What Sticks?'),
  ('made-to-stick-1-simple-4762', 'Made to Stick', 'Chip and Dan Heath', 2, '1. Simple'),
  ('made-to-stick-2-unexpected-30ed', 'Made to Stick', 'Chip and Dan Heath', 3, '2. Unexpected'),
  ('made-to-stick-3-concrete-0e09', 'Made to Stick', 'Chip and Dan Heath', 4, '3. Concrete'),
  ('made-to-stick-4-credible-fb0b', 'Made to Stick', 'Chip and Dan Heath', 5, '4. Credible'),
  ('made-to-stick-5-emotional-8bf7', 'Made to Stick', 'Chip and Dan Heath', 6, '5. Emotional'),
  ('made-to-stick-6-stories-22be', 'Made to Stick', 'Chip and Dan Heath', 7, '6. Stories'),
  ('made-to-stick-epilogue-what-sticks-75cf', 'Made to Stick', 'Chip and Dan Heath', 8, 'Epilogue: What Sticks'),
  ('made-to-stick-sticky-advice-and-reference-guide-390c', 'Made to Stick', 'Chip and Dan Heath', 9, 'Sticky Advice and Reference Guide'),
  ('how-to-be-good-at-life-1-introduction-and-founda-a811', 'How to Be Good at Life', 'Ben Meer', 1, '1. Introduction and Foundation'),
  ('how-to-be-good-at-life-2-define-a0b2', 'How to Be Good at Life', 'Ben Meer', 2, '2. Define'),
  ('how-to-be-good-at-life-3-reverse-engineer-6df6', 'How to Be Good at Life', 'Ben Meer', 3, '3. Reverse Engineer'),
  ('how-to-be-good-at-life-4-implement-14f1', 'How to Be Good at Life', 'Ben Meer', 4, '4. Implement'),
  ('how-to-be-good-at-life-5-validate-1bdf', 'How to Be Good at Life', 'Ben Meer', 5, '5. Validate'),
  ('how-to-be-good-at-life-6-evolve-cfb8', 'How to Be Good at Life', 'Ben Meer', 6, '6. Evolve'),
  ('how-to-be-good-at-life-7-conclusion-and-bonus-sy-246b', 'How to Be Good at Life', 'Ben Meer', 7, '7. Conclusion and Bonus Systems')
) as v(id, book, author, n, chapter)
where i.id = v.id;

-- Ali is reading both: put them under Reading now, at the first chapter.
update items set status = 'reading', opened_at = coalesce(opened_at, now())
where status = 'unread' and id in ('made-to-stick-introduction-what-sticks-6895', 'how-to-be-good-at-life-1-introduction-and-founda-a811');
