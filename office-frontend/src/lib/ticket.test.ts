import { describe, expect, it } from 'vitest'
import { MODULE_NAMES } from './modules'
import { TICKET_MODULE, TICKET_RIGHTS } from './ticket'

describe('constants', () => {
  it('ticketModuleTest', () => {
    // The code the backend spells the switch with, and one the module screen has a name for.
    expect(TICKET_MODULE).toBe('TICKET')
    expect(MODULE_NAMES[TICKET_MODULE]).toBe('Tickets')
  })

  it('ticketRightsTest', () => {
    expect(TICKET_RIGHTS).toEqual({ read: 'TICKET_READ', write: 'TICKET_WRITE' })
  })
})
