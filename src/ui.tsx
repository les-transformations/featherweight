import { render } from '@create-figma-plugin/ui'
import '!./ui/styles.css'

import { App } from './ui/App'
import { loadWindowFont } from './ui/windowFont'

loadWindowFont()

export default render(App)
