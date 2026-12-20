import { originState } from '../../lib/origin'

/**
 * What a mask opened from the overview returns to.
 *
 * <p>Without it, saving a record reached from the overview would drop the user into its list,
 * which is not where they were.
 */
export const ORIGIN = originState('/', 'Übersicht')
