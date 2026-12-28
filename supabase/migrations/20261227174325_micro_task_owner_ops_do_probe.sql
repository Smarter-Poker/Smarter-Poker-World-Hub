SET LOCAL lock_timeout = '3s';
DO $$
BEGIN
  IF to_regclass('public.micro_task_owner_ops_do_probe') IS NOT NULL THEN
    RAISE EXCEPTION 'already exists';
  END IF;
END $$;
CREATE TABLE public.micro_task_owner_ops_do_probe (id integer PRIMARY KEY);
ALTER TABLE public.micro_task_owner_ops_do_probe ENABLE ROW LEVEL SECURITY;