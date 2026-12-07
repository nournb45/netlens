import { TabStrip } from './TabStrip'
import { AddressBar } from './AddressBar'

export function TopBar(): JSX.Element {
  return (
    <div className="shrink-0 bg-bg">
      <TabStrip />
      <AddressBar />
    </div>
  )
}
