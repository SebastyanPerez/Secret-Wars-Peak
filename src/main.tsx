import { render } from 'preact';
import './styles/app.css';
import { App } from './App';
import { themeMode } from './state/appState';

document.documentElement.setAttribute('data-theme', themeMode.value);

const mount = document.getElementById('app');
if (mount) {
  render(<App />, mount);
}
