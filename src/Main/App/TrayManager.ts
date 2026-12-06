import { app, Tray, Menu, nativeImage } from 'electron';
import { State } from './State';

const TRAY_ICON_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAFUklEQVR4nM2XXYxdVRXHf2vv83XvnJnp9GNajZG2TjCgMLWNBpNBm1T5EF4IXuUReLDB2KgoKonPNhpNiJOYQIjVND7YGwwYEZEJmaQVlXTSxlgipYEKDXbC0I/5uPeee87ey4dzB6a9d6ZlGIz/ZD/cvddZ//9ee+217haWoqaWurjFn7u+r4MXz7ytrGd1OAeDH9kgUz+Wi8txSNfCrkfDa3d99TveFzcbm9zk84YCZpUSvAmr4l3rb8YEh09O/fZnTO3Nl4oQgFrtkK3Xv+K23fvvL4bxpu/ZuPIF326iRQvEALpKfgH1SJBgogoua07k2Vs/ee1X1zy3yCm1mtp6Xdy1902PEaeTIta67GIuIuZ97LwrEqrqbTwYqjpHNr/75IHNR2o1tQZgZN/MgBq7vySfbYuYEMSCyBoNK2LC0re1auz+kX0zAwCmXhdH098fpBvGSgOJ1mjXXRCRyGWz7SDdMEbT31+vizMj+zTGy60+a3kRsR8U+RIR1mctj5dbR/ZpbHx2PgHdrUXTgK7Vma8ANR2u3T47nxgTewUWEOkyFS47yatwf8k3yxoJwIKJvQadqZ47L3y3c2PAGvAKuuR2LhIWrry0i0KMudRuCQxA0HOpgzSRd8icB++VrIC5eaUvEQILTsEI5AXkhTLQZzBS2uYOslyJguVjt6KAX3yjn9HtIaEV4hAWWsq/zjieP55x8PkWcw0liUqSTYOWb99VZc+OiE2DhmamvDHjeOZom/HfN7DSu5ytmHTVWEgT4fR0wc+fajBxvM3otoCHvtzHwe8OsnFQaBcKAj+6N+WezyfMNZXH/9Tkib9k9FcMX/p0jFmG/IoRyIvy/KZeyfnBgTn6K4bPXhfy+DcHGN0e8OBdfXzr0VlGPhwwdn2I8/DgY3M89UKL9QOGLUOGT24NsRaKgl55vnIEFrO5Egmb1xmG1xmOnMh5+miGV9izI2J4naWZKc6XCff1O6vsvaPKzpGQLIeJYxnO9Sa/YgQW4bWT3QqBhdenPUagvyJsGRL+ebrg1xNNHrizyi07I27ZGdFqKy+fKTjwXJMnX8hIIsH3OIerEgDvXkFVSDrFuvDQbEMcGX76RIPjrxZ87oaIG7cF3LA1YHR7yCN7Q9546wIvnizoi+kScVUCVEuyiwueOISbPxGhCq+edZw970lCyB38ZrLF7/7aohIJuz4WcvChQaqxMLo94PCJnDTpzsYVBThfhl4E0opwzbDla7dVuOm6EIDH/thgvql8dJNh/339TBxr8/eXc6YveNalZZ0wBs7MeELT+yasKGDjQOnk7rGEu8eSd+b/c87zyJMN/vBiRn9FyHL4zMcD9uzobqTPHG0z+Y821coqcuCXf27yofVlgxSB+aZyetox9UrBm+ccaUVQhUam3PbDC9y4LWDrZkuaCAst5aXXHYdPtBHK8t2rJF9BQIvCvfuViBBaqMRCf1XwfnEe3jznee1sRu4U1XIuDoVqLIgs2w9WFjCUCnLZBVYtM9lf1qiiAJLwUvtFu+XIlwrwvRZdz9neUC0b03uABzA+MwL0rShzrVFy9fnMiDHxUAtkUoKKB3kPe14txHe4Jk081DKnxiXD6LMmToyquis7eH9QVWfixGD02VPjkkmtpvbYlrf7pMHTJko/0H/Gqtq28UDk2/NHtModnzq7YcEAnBrfOCvePazqnI0HIlWfg3baz5oMp+rz0rdz4t3Dp8Y3zkLnXVCrHbInD2w+krdmblfvJ8J0ODRhakUCEROJmHCVIxKRQEyY2jAdDtX7ibw1c3v5Kjpk63Vx/x+P0y4RHfwvnuf/BWA8phQQOpMDAAAAAElFTkSuQmCC';

let showWindow: (() => void) | null = null;

function BuildMenu(): Menu {
  return Menu.buildFromTemplate([
    { label: `Status: ${State.chatgptReady ? 'Ready' : 'Loading...'}`, enabled: false },
    { type: 'separator' },
    { label: 'Show Window', click: () => { if (showWindow) showWindow(); } },
    { type: 'separator' },
    { label: 'Quit', click: () => app.exit(0) },
  ]);
}

export function RefreshTrayMenu(): void {
  if (!State.tray) return;
  State.tray.setToolTip(`ChatGPT Bridge — ${State.chatgptReady ? 'Ready' : 'Loading...'}`);
  State.tray.setContextMenu(BuildMenu());
}

export function CreateTray(onShowWindow: () => void): void {
  showWindow = onShowWindow;
  const icon = nativeImage.createFromDataURL(TRAY_ICON_DATA_URL);
  if (icon.isEmpty()) {
    console.error('[chatgpt-bridge] tray icon failed to decode; tray may be invisible');
  }
  const size = process.platform === 'darwin' ? 16 : 22;
  State.tray = new Tray(icon.resize({ width: size, height: size }));
  RefreshTrayMenu();
}
