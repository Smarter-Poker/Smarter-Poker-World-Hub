// What a claimant is told about their own venue claim. Both screens that show it ask here.
const OPEN = ['pending', 'under_review'];

export const venueClaimIsOpen = (claim) => OPEN.includes(claim?.status);
export const venueClaimHoldsTheForm = (claim) => venueClaimIsOpen(claim) || claim?.status === 'approved';

export function venueClaimWords(claim) {
  if (!claim?.status) return null;
  if (venueClaimIsOpen(claim)) {
    return {
      title: 'Your Claim Is Under Review',
      detail: "Our Staff Checks Every Claim. Nothing Is Approved Yet, And You Do Not Manage This Venue Yet. What Settles It: A Yes From The Venue's Own Listed Email Or Phone. You Get A Notice Here When It Is Decided.",
    };
  }
  if (claim.status === 'approved') return { title: 'Your Claim Was Approved', detail: 'You Can Manage This Venue.' };
  if (claim.status === 'rejected') return { title: 'Your Claim Was Not Approved', detail: 'You Can Send A New Claim With More Evidence.' };
  return { title: 'Your Claim Is No Longer Active', detail: 'You Do Not Manage This Venue.' };
}
