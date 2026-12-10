/** The shared-element id under which an enterprise's name travels from the list to its details page. */
export function enterpriseNameFlight(enterpriseId: string) {
  return `admin-enterprise-name:${enterpriseId}`;
}
