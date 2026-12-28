# Twelve installs are recorded (2026-12-28)

On December 27 twelve migrations went into production straight from work in progress (Micro Tasks
owner tools, invite links, the weekly games email) and no file on any main held them. Club Arena
refuses every pull request once an unrecorded install is 24 hours old, so all of them would have
stopped from 11:42 AM Chicago on December 28.

Nine are recorded here. Three are recorded in Club Arena, whose manifest is made for bytes a guard would
refuse if they were new: a trial function, the install that dropped it 36 seconds later, and the invite tables,
whose row security was switched on by the next install three seconds later.

Each file here is what production stored for that version, byte for byte (md5 compared with
`supabase_migrations.schema_migrations`). Nothing is installed again. Seven are trials that made
and dropped throwaway tables. #4973 and #4977 carry later copies of three of these under other
numbers; those pull requests keep their code and drop the copies when they are brought up to date.
