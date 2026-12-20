-- Wave 4b: Partial composite index for kingsClubInviteOffers pending queue scans ordered by created_at ASC
CREATE INDEX IF NOT EXISTS idx_club_invite_chip_offers_pending_created
    ON public.club_invite_chip_offers (created_at ASC)
    WHERE status = 'pending';
