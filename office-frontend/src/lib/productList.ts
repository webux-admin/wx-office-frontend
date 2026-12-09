/**
 * The columns the product list shows where nobody chose: the columns it always had.
 *
 * <p>Keys of the server's catalogue (backend ADR-0186), so the same word picks the column on
 * screen and the column the search runs through. The bar code is offered but not shown: the
 * search looks into it anyway, because a scanner reads it.
 */
export const PRODUCT_LIST_DEFAULT_COLUMNS = [
  'productNumber',
  'name',
  'type',
  'unit',
  'vat',
  'basePrice',
  'state',
]

/** The column that names the product and opens it; it cannot be hidden. */
export const PRODUCT_LIST_FIXED_COLUMN = 'name'
