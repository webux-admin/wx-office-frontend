import { useLocation } from 'react-router'

/** For tests: shows where the address stands, for a question after a navigation. */
export function TestAddress() {
  const { pathname, search } = useLocation()
  return <output data-address>{pathname + search}</output>
}
