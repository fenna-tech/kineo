-- A practice's own word for the people it sees (MAR-140).
--
-- Account setup and Practice profile offer Patients, Residents, Clients or Other. With
-- Other the practice types its word for one person and for more than one ("member",
-- "members"); the apps use both. When set, the two words win over person_term.
--
-- person_term is left as it was, so older app versions, which don't know these columns,
-- keep showing the built-in word they did before. The apps check the words more closely
-- (letters, spaces, hyphens, apostrophes and full stops); the server keeps them tidy:
-- both or neither, trimmed, single spaces, 1 to 30 characters.

create function public.person_word_valid(word text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select word is not null
    and char_length(word) between 1 and 30
    and word = btrim(word)
    and word !~ '\s\s'
    and word !~ '[[:cntrl:]]'
$$;

alter table public.practice_settings add column person_term_singular text
  check (person_term_singular is null or public.person_word_valid(person_term_singular));

alter table public.practice_settings add column person_term_plural text
  check (person_term_plural is null or public.person_word_valid(person_term_plural));

alter table public.practice_settings add constraint practice_settings_person_words_together
  check ((person_term_singular is null) = (person_term_plural is null));
