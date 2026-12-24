# Offerwall activity table recorded

Production installed `20261223003425_offerwall_user_activity` at 6:34 PM Chicago on December 22, 2026.
`20261223013537_offerwall_activity_owner_read.sql` describes it as already installed, but no repository
held the file, so Club Arena's `Installed and merged migrations agree` check failed on its main and on
every pull request once the 24 hour grace ended.

`supabase/migrations/20261223003425_offerwall_user_activity.sql` is production's SQL byte for byte:
md5 `4bbd31c387f5d6107c3491b03661f745`, equal to the stored statements in
`supabase_migrations.schema_migrations`. It is already installed and must not be replayed. Its first
SELECT policy was replaced by `20261223013537`; nothing about the live table changes.
