# Карта кода Хвои

Карта для задач по Windows. Сверена с версией 0.4.62, коммит `d5f0c69`, и текущими инструментами проверки. Сначала найди название из интерфейса в первой таблице. Правила работы с проектом лежат в [AGENTS.md](../AGENTS.md).

## Как назвать задачу

| Как написать в чате | Где начинать | Куда идти за поведением и данными |
|---|---|---|
| «Главная → Плейлисты дня / Повторить» | [Home.tsx](../src/renderer/pages/Home.tsx), `DailyRow`; [DailyCard.tsx](../src/renderer/ui/DailyCard.tsx) | `library.loadForYou` → `vk:forYou` → `audio.forYou` → `catalog.ts`. Отбор карточек в `dailyLogic.ts`. Успешный список хранится в памяти, после ошибки запрос можно повторить. |
| «Главная → Мои плейлисты / Все» | [Home.tsx](../src/renderer/pages/Home.tsx), [Crates.tsx](../src/renderer/ui/Crates.tsx), [HScroll.tsx](../src/renderer/ui/HScroll.tsx) | `library.loadPlaylists`, `playlists.loadPlaylistTracks`, [Playlists.tsx](../src/renderer/pages/Playlists.tsx). |
| «Главная → Забытое любимое» | [Home.tsx](../src/renderer/pages/Home.tsx), `MixCrate` | `store/mixes.ts` → `wave/mixes.ts` (`forgottenFavs`). |
| «Главная → Новое у артистов из Моего» | [ArtistsBox.tsx](../src/renderer/ui/ArtistsBox.tsx) | `store/artists.ts` → `artistsLogic.ts` (`topArtists`, `isFresh`) → `vk:artistTracks`. Здесь исходный список строится из треков «Моё». |
| «Главная → Свежее из подписок SoundCloud» | [ArtistsBox.tsx](../src/renderer/ui/ArtistsBox.tsx), `ScFeedRow` | `store/sc.ts` (`loadFeed`) → `scacc:feed`, группировка в `feedArtists.ts`. |
| «Волна ВК / SoundCloud / Обе → настройки / повторы / догрузка» | [WaveCard.tsx](../src/renderer/ui/WaveCard.tsx) | `store/wave.ts` собирает кандидатов и проверяет очередь перед добавлением. `wave/picker.ts` выбирает треки и ограничивает ожидание второго сервиса, если готовой пачки уже хватает. `wave/tune.ts` применяет фильтры, `wave/profile.ts` обновляет вкус. |
| «Моё → поиск / перемешать» | [Mine.tsx](../src/renderer/pages/Mine.tsx) | `library.loadMine` → `vk:myTracks` → `audio.myTracks`. Локальный фильтр и запуск списка живут в `Mine`. |
| «Подписки → ВК / SoundCloud / стрелки» | [Subscriptions.tsx](../src/renderer/pages/Subscriptions.tsx) | `store/artistSubscriptions.ts` → `main/ipc/artistSubscriptions.ts` → `webArtists.ts` или `soundcloud.artistSubscriptions`. |
| «Подписки → поиск исполнителя / крестик» | [SubscriptionArtistSearch.tsx](../src/renderer/ui/SubscriptionArtistSearch.tsx) | `vk:artistSearch` + `matchVkArtists`, либо `sc:users` с обязательным наличием треков. |
| «Артист → открыть из плеера / аватар / подписаться» | [Artists.tsx](../src/renderer/ui/Artists.tsx), [Artist.tsx](../src/renderer/pages/Artist.tsx) | `ui.openArtist`, запросы профиля и `artists:follow`, `store/artistSubscriptions.ts`. ВК дополнительно использует `profileFollow.ts`. |
| «Артист → новые / старые / популярность / вопросик» | [Artist.tsx](../src/renderer/pages/Artist.tsx), [TrackRow.tsx](../src/renderer/ui/TrackRow.tsx) | `artistsLogic.ts` сортирует и готовит подпись. Страницы приходят из `vk:artistTracksPage` или `sc:artistTracksPage`. Обогащение метаданных использует `main/metadata/artistTracks.ts`. |
| «Общий поиск → подсказки сверху» | [TopBar.tsx](../src/renderer/ui/TopBar.tsx), [searchSuggest.ts](../src/renderer/ui/searchSuggest.ts) | Запросы к ВК, подсказки и профили SoundCloud, история из `store/ui.ts`. |
| «Общий поиск → выдача / фильтр ВК или SC» | [Search.tsx](../src/renderer/pages/Search.tsx) | `mergeSearch.ts`, `searchTags.ts`; ВК и SoundCloud запрашиваются отдельно. Ссылка SoundCloud открывается через [ScLink.tsx](../src/renderer/pages/ScLink.tsx). |
| «SoundCloud → Лайки / Плейлисты / Лента» | [SoundCloud.tsx](../src/renderer/pages/SoundCloud.tsx) | `store/sc.ts`, `main/sc/soundcloud.ts`, `main/sc/scAuth.ts`. |
| «Настройки → SoundCloud → Автоподключение», «Поиск / SoundCloud → Переподключить» | [ScConnection.tsx](../src/renderer/ui/ScConnection.tsx) | `store/scConnection.ts` → `main/ipc/scConnection.ts` → `main/sc/connection.ts`. В `soundcloud-connection.json` хранится режим и адрес личного прокси. Старые local, alternate и zapret при чтении означают auto. Вкладка личного прокси свёрнута, если он не выбран. Точный список хостов reCAPTCHA для входа — `scCaptchaHosts` в `shared/scConnection.ts`, используется PAC сессии SoundCloud и локальным туннелем `autoRoute.ts`. |
| «Плейлист → поиск / перетащить трек / удалить» | [PlaylistPage.tsx](../src/renderer/pages/PlaylistPage.tsx), [VirtualTrackList.tsx](../src/renderer/ui/VirtualTrackList.tsx) | `playlists.ts` использует ключ сервиса, владельца и плейлиста из `playlistLogic.ts`. Локальные списки сохраняет `localPlaylists.ts`, списки ВК меняются через `pl:*`. |
| «Плейлист / ссылка SoundCloud → перенести в ВК» | [PlaylistActions.tsx](../src/renderer/ui/PlaylistActions.tsx) | `transfer.ts` → `shared/match.ts` → `playlists.createPlaylistWith`. |
| «Большой плеер / нижний мини-плеер» | [Stage.tsx](../src/renderer/ui/Stage.tsx), `Stage` / `MiniBar`; [Waveform.tsx](../src/renderer/ui/Waveform.tsx) | `store/player.ts`, `playerInstance.ts`, `player/engine.ts`. Широкая раскладка включается в `App.tsx` с 1100 px. |
| «Плеер → кто играет / вернуться к источнику» | [Stage.tsx](../src/renderer/ui/Stage.tsx), [Queue.tsx](../src/renderer/pages/Queue.tsx) | `ui/source.ts` формирует подписи, `store/sourceNav.ts` открывает экран. |
| «История / Похожее / Не нравится / Очередь» | [History.tsx](../src/renderer/pages/History.tsx), [Similar.tsx](../src/renderer/pages/Similar.tsx), [Disliked.tsx](../src/renderer/pages/Disliked.tsx), [Queue.tsx](../src/renderer/pages/Queue.tsx) | `App.boot` пишет историю и число запусков через `playerHooks.trackStart`. `trackChange` даёт Волне сигнал о предыдущем треке и его источнике. «Похожее» вызывает `sc:related` или `vk:recommendations`. Дизлайки хранятся в профиле Волны, порядок — в `player/queue.ts`. |
| «Трек → … / правая кнопка / выбрать несколько» | [TrackRow.tsx](../src/renderer/ui/TrackRow.tsx), [TrackMenu.tsx](../src/renderer/ui/TrackMenu.tsx) | `useSelection.ts`, `VirtualTrackList.tsx`. Конкретные действия идут в плеер, плейлисты, подписки или загрузки. |
| «Загрузки → скачать / повторить / открыть папку» | [Downloads.tsx](../src/renderer/pages/Downloads.tsx), [TrackRow.tsx](../src/renderer/ui/TrackRow.tsx) | `store/downloads.ts` → `dl:*` → `main/downloads/manager.ts` и `runtime.ts`. `dl:retry` повторяет задание с треком исходного сервиса. |
| «Настройки → Общие / Клавиши» | [Settings.tsx](../src/renderer/pages/Settings.tsx), `ShortcutRow` | `shared/shortcuts.ts` собирает сочетание, `settings:set` сохраняет его в `settings.json`. [shortcuts.ts](../src/main/system/shortcuts.ts) регистрирует одиночные клавиши и модификаторы через Electron, пары — через `rawKeyboard.ts` и `shortcutChords.ts`. Команды приходят в `App.boot`, ошибки регистрации — через `settings:shortcutFailures`. |
| «Аватар → меню / F5 / окно / трей» | [TopBar.tsx](../src/renderer/ui/TopBar.tsx) | `main/index.ts` (`createWindow`, `win:reload`), `system/tray.ts`, `player/media.ts`. |
| «Alt+Tab → нагрузка при открытой Хвое» | [windowActivity.ts](../src/main/system/windowActivity.ts), [App.tsx](../src/renderer/App.tsx) | Electron отправляет `sys:state` при смене фокуса и видимости. `store/ui.ts` держит снимок позиции для интерфейса; `waveCanvas.ts` останавливает отрисовку, звуком по-прежнему управляет `player/engine.ts`. |
| «Вход ВК / капча / слетела сессия» | [Login.tsx](../src/renderer/pages/Login.tsx), `CaptchaModal` в [App.tsx](../src/renderer/App.tsx) | `main/auth/webSession.ts`, `webToken.ts`, `captcha.ts`, `main/vk/client.ts`. |
| «Обновление / установить / скачать новую Хвою» | [UpdateBanner.tsx](../src/renderer/ui/UpdateBanner.tsx) и `UpdatesRow` в `Settings.tsx` | `store/updates.ts` → `main/system/updater.ts`; выпуск через [release.yml](../.github/workflows/release.yml). |
| «Поменяй цвет / меню / наведение / размеры» | [app.css](../src/renderer/theme/app.css), [tokens.css](../src/renderer/theme/tokens.css), [icons.tsx](../src/renderer/ui/icons.tsx) | Для подсказок `Tooltip.tsx`, диалогов `Dialog.tsx`, обложек `Cover.tsx`. |

Например, «Главная → Плейлисты дня → карточка: меньше текст» ведёт прямо к `DailyCard.tsx` и правилам `.daily` в `app.css`. «Главная → Плейлисты дня → после ошибки не появляются» ведёт к `library.loadForYou` и ответу `vk:forYou`.

## Как проходит действие

**Кнопка → экран или компонент → хранилище состояния → `window.api` → обработчик → сервис или файл.** Пример с подписками ВК: `Subscriptions.tsx` показывает состояние `store/artistSubscriptions.ts`. Хранилище вызывает `artists:subscriptions`, разрешённый в `shared/ipc.ts`. Мост `preload/index.ts` передаёт вызов в Electron. Обработчик `main/ipc/artistSubscriptions.ts` вызывает `main/vk/webArtists.ts`, получает карточки и возвращает их экрану.

**Трек → очередь → источник → движок → обратный сигнал.** `player.ts` управляет очередью и попытками запуска. `playerInstance.ts` выбирает локальный файл, текущую или свежую ссылку, при отказе ищет совпадение на другой платформе. `engine.ts` управляет звуком. События процесса идут обратно в хранилище, затем в плеер, историю и Волну.

**Три разные даты и счётчики.** ВК и SoundCloud поставляют дату публикации или релиза и иногда счётчик сервиса. `store/stats.ts` хранит личные реакции и число запусков, `wave/profile.ts` — веса и запреты для подборок. История слушателя и счётчик всех прослушиваний трека принадлежат разным частям программы.

## Указатель файлов

Пути в этом разделе считаются от указанной папки. В первой таблице выше есть ссылки на экраны.

### `src/main` — Windows, сеть, файлы и системные службы

| Файл | Ответственность |
|---|---|
| `index.ts` | Окно, запуск Electron, создание служб, соединение обработчиков, F5 и глобальные бинды. |
| `auth/webSession.ts` | Веб-сессия ВК, окно входа, получение данных сессии, журнал. |
| `auth/webToken.ts` | Разбор данных входа и обновление сессии через `TokenKeeper`. |
| `auth/captcha.ts` | Ожидание ввода капчи, её отмена и таймаут. |
| `auth/profileFollow.ts`, `auth/profileFollowLogic.ts` | Действия на веб-профиле артиста и распознавание кнопки и статуса. |
| `vk/client.ts` | Низкоуровневый клиент ВК, сетевые ошибки, повторы и обновление доступа. |
| `vk/audio.ts` | Библиотека, поиск, каталог, подписки, треки артистов и операции с плейлистами ВК. |
| `vk/models.ts`, `vk/catalog.ts` | Преобразование полей трека и плейлиста, разбор вложенных разделов каталога. |
| `vk/webArtists.ts`, `vk/webArtistsLogic.ts` | Веб-раздел «Музыканты», получение карточек и аватарок, различение входа и перенаправлений. |
| `vk/mock.ts`, `vk/mockServer.ts` | Тестовый каталог и локальная выдача треков для `dev:mock`. |
| `sc/scAuth.ts` | Окно входа и сессия SoundCloud, действия, для которых используется сайт. |
| `sc/soundcloud.ts` | Поиск, профили, лайки, подписки, плейлисты, лента, потоки, форма волны и комментарии SoundCloud. |
| `sc/connection.ts`, `sc/localProxy.ts`, `sc/autoRoute.ts`, `sc/mediaRelay.ts` | Выбранный автоматический режим запускает локальный CONNECT и ByeDPI при старте Хвои. Для доменов SoundCloud на порту 443 запрашивает IPv4 по HTTPS у Cloudflare, пробует другой адрес CDN или системный DNS при отказе. Адреса хранятся в памяти. Сертификат проверяет Chromium. Сессия SoundCloud, аудио и обложки используют один маршрут. Проверка запрашивает сайт, каталог и начало звука. |
| `metadata/artistTracks.ts`, `metadata/artistTracksLogic.ts` | Получение и сопоставление недостающих метаданных трека, с ограничениями по источнику. |
| `downloads/manager.ts` | Очередь задач, прогресс, отмена, индекс и подготовка параметров ffmpeg. |
| `downloads/runtime.ts` | Файловые операции, запуск ffmpeg, обложки и протокол локального воспроизведения. |
| `downloads/filename.ts` | Безопасное имя MP3 и разрешение конфликтов имён. |
| `ipc/handlers.ts`, `ipc/artistSubscriptions.ts` | Регистрация типизированных каналов Electron и обработчики списка подписок. |
| `system/boot.ts`, `system/tray.ts` | Порядок запуска, создание окна, фон и команды из трея. |
| `system/settings.ts`, `system/settingsLogic.ts`, `system/jsonFile.ts` | Настройки, значения по умолчанию, миграции и чтение и запись JSON. |
| `system/discord.ts`, `system/discordActivity.ts` | Соединение с Discord и формирование карточки прослушивания. |
| `system/updater.ts` | Проверка, скачивание, статусы и установка обновления Windows. |

### `src/renderer` — экраны, состояние и плеер

| Файл или группа | Ответственность |
|---|---|
| `index.html`, `main.tsx`, `App.tsx` | HTML и политика ресурсов окна, вход React и журнал ошибок, оболочка, подключение системных событий. |
| `pages/Pages.tsx` | Соответствие ключа вкладки её экрану. Остальные экраны перечислены по пользовательским названиям в первой таблице, `PhoneMine.tsx` относится к телефону. |
| `player/engine.ts`, `player/crossfade.ts` | Два аудиоэлемента, HLS, регулировка и смешивание звука, расчёт перехода и повтор загрузки. |
| `player/queue.ts`, `player/shuffle.ts`, `player/media.ts` | Индекс и режимы очереди, перемешивание, медиаклавиши и Media Session. |
| `store/player.ts`, `store/playerInstance.ts` | Состояние воспроизведения, последовательность команд, восстановление, разрешение потоков и публикация событий. |
| `store/wave.ts`, `wave/picker.ts`, `wave/profile.ts`, `wave/tune.ts`, `wave/mixes.ts` | Сбор треков, ранжирование, реакции, настройки Волны, подборка давно не слышанных треков. |
| `store/ui.ts`, `store/navLogic.ts`, `store/sourceNav.ts` | Текущий экран, поиск и тосты, история переходов и возврат к источнику очереди. |
| `store/library.ts`, `store/dailyLogic.ts`, `store/mixes.ts` | Своё, списки плейлистов, каталог рекомендаций ВК, плейлисты дня и локальные миксы. |
| `store/playlists.ts`, `store/playlistLogic.ts`, `store/localPlaylists.ts`, `store/transfer.ts` | Операции над плейлистами, обновление интерфейса и откат при отказе, локальные данные и перенос в ВК. |
| `store/artistSubscriptions.ts`, `store/artists.ts`, `store/artistsLogic.ts`, `store/localArtists.ts` | Списки аккаунтов, артисты из библиотеки, поиск, сбор и сортировка страниц треков, локальные данные и утилиты сравнения артистов. |
| `store/sc.ts`, `store/downloads.ts` | SoundCloud аккаунт, лайки, лента и плейлисты, состояние загрузок в окне. |
| `store/history.ts`, `store/historyLogic.ts`, `store/stats.ts`, `store/statsLogic.ts` | События истории, группировка по дням, локальные счётчики и их форматирование. |
| `store/settings.ts`, `store/discord.ts`, `store/updates.ts`, `store/json.ts` | Применение настроек в окне, соединение со статусом Discord и обновлениями, чтение локального состояния. |
| `ui/TopBar.tsx`, `ui/Stage.tsx`, `ui/Waveform.tsx`, `ui/WaveCard.tsx` | Шапка, плееры, дорожка перемотки, карточки и фильтры Волны. |
| `ui/TrackRow.tsx`, `ui/TrackMenu.tsx`, `ui/SrcBadge.tsx`, `ui/useSelection.ts`, `ui/VirtualTrackList.tsx` | Строка трека, команды, значки источников, выделение, отрисовка длинного списка и перестановка. |
| `ui/Artists.tsx`, `ui/ArtistsBox.tsx`, `ui/SubscriptionArtistSearch.tsx`, `ui/feedArtists.ts` | Ссылки на профили, витрина артистов на главной, поиск в подписках, группировка ленты. |
| `ui/Crates.tsx`, `ui/DailyCard.tsx`, `ui/HScroll.tsx`, `ui/PlaylistActions.tsx` | Карточки плейлистов, карусели, общие действия над набором треков. |
| `ui/mergeSearch.ts`, `ui/searchSuggest.ts`, `ui/searchTags.ts` | Объединение результатов, автодополнение и поисковые теги. |
| `ui/ScComments.tsx`, `ui/commentAt.ts`, `ui/source.ts`, `ui/format.ts` | Комментарии SoundCloud по времени, подпись источника, время, множественное число и форма волны. |
| `ui/Cover.tsx`, `ui/Dialog.tsx`, `ui/Tooltip.tsx`, `ui/icons.tsx`, `ui/UpdateBanner.tsx` | Общие визуальные элементы, подтверждения и баннер обновления. |
| `ui/layout.ts`, `ui/BottomBar.tsx`, `ui/PhoneHeader.tsx`, `ui/PhoneStage.tsx`, `ui/PullRefresh.tsx` | Выбор платформы, телефонная навигация, плеер и обновление свайпом. |
| `theme/app.css`, `theme/tokens.css`, `theme/fonts.css`, `theme/phone.css`, `assets/fonts/` | Стили Хвои, цветовые и шрифтовые переменные, локальные шрифты и телефонная раскладка. |

### Общие части, сборка и проверки

| Путь | Ответственность |
|---|---|
| `src/preload/index.ts`, `src/preload/api.d.ts` | Мост Electron и описание `window.api`. |
| `src/shared/ipc.ts`, `src/shared/channels.ts`, `src/shared/types.ts`, `src/shared/friendly.ts` | Схема вызовов и событий, общая таблица команд, модели, пользовательские ошибки. |
| `src/shared/list.ts`, `src/shared/match.ts`, `src/shared/trackMetadata.ts` | Уникальность элементов, сопоставление музыки, разбор дат и ISRC. |
| `src/shared/store.ts`, `src/shared/updateFeed.ts`, `src/shared/updates.ts`, `src/shared/vkSubscriptionStatus.ts` | Общие настройки, источник и состояния обновлений, причины сбоев подписок. |
| `package.json`, `package-lock.json`, `electron.vite.config.ts` | Версия, команды, упаковка Electron и зафиксированные зависимости. |
| `.github/workflows/release.yml` | Windows. Проверки, сборка и публикация версии. |
| `eslint.config.mts`, `tsconfig*.json`, `vitest.config.mts`, `tests/` | Статические проверки и тесты. Подбирай тесты по разделу ниже. |
| `dev/make-fixtures.mts`, `dev/probe/`, `dev/release.mts`, `dev/release-status.mts` | Тестовые аудио, песочница интерфейса, отправка релизного коммита и проверка наличия версии для GitHub Actions. |
| `design/`, `resources/`, `build/` | Черновики дизайна, иконки и ресурсы сборки. |
| `src/mobile/`, `android/`, `vite.mobile.config.ts`, `capacitor.config.ts`, `.github/workflows/android.yml` | Android. Свой мост и хранилище, вход, фоновый плеер и ручная сборка. Работа по этой платформе на паузе. |

## Где остаются данные

| Что | Где искать чтение и запись |
|---|---|
| Настройки и миграции Windows | `main/system/settings.ts`. Файлы `settings.json` и `migrations.json` в папке данных Electron. |
| Плейлисты Хвои и локальные лайки SoundCloud | `lpl:get/set` и `scl:get/set` в `main/index.ts`, файлы `khvoya-playlists.json`, `sc-likes.json`. |
| Файлы песен и список скачанного | Папка из настроек, `downloads.json` с индексом и `main/downloads/runtime.ts`. |
| История, личные счётчики, очередь, недавние треки и поиски | `localStorage` окна. Начинай с `store/history.ts`, `stats.ts`, `player.ts`, `ui.ts`. |
| Вкус Волны и фильтры | `wave-profile.json` через `wave:get/set`, фильтры в `localStorage` через `store/wave.ts`. |
| Подписки и сетевые кэши | В памяти процесса и окна. Подписки читает сервис, кэш привязан к аккаунту в `store/artistSubscriptions.ts`. |
| Сессии ВК и SoundCloud, журнал | `main/auth/webSession.ts` и `main/sc/scAuth.ts`, журнал `%APPDATA%/Хвоя/khvoya.log`. |

## Какие проверки открыть

- **Плеер и Волна.** `player-store`, `engine-refresh`, `queue`, `crossfade`, `shuffle`, `history`, `stats`, `wave`, `wave-tune`, `mixes`.
- **ВК и подписки.** `vk-client`, `vk-audio`, `vk-models`, `catalog`, `web-session`, `captcha`, `profile-follow`, `vk-web-artists`, `vk-web-artist-loading`, `artist-subscriptions`, `artist-subscriptions-ipc`.
- **SoundCloud, артист и поиск.** `soundcloud`, `sc-auth`, `sc-store`, `sc-comments`, `artists`, `artist-track-metadata`, `feed-artists`, `local-artists`, `search-suggest`, `search-tags`, `merge-search`, `match`.
- **Подключение SoundCloud.** `sc-connection` — проверка адресов, изоляция маршрута, HLS, перемотка и отказы. При выходе локального процесса `ScConnection.recover` делает одну попытку перезапуска в минуту без повторной остановки завершённого процесса. Для встроенного способа в dev подготовь программу через `npm run prepare:byedpi`. Windows-релиз делает это автоматически.
- **Автоподключение SoundCloud (Windows).** `sc-auto-route` проверяет допустимые адреса, кэш, резервный DNS и таймауты. `sc-connection-store` проверяет состояние интерфейса. Для живой проверки сайта, API и загрузки публичного скрипта CAPTCHA через локальный модуль задай `KHVOYA_SC_PROBE=1`. При диагностике отмечай, был ли активен VPN. Успех с VPN не подтверждает доступ без него. 18.12.2026 журнал зафиксировал три сбоя загрузки Google reCAPTCHA при доступном SoundCloud. Проверка пользователя выполняется обычным способом на сайте.
- **Плейлисты, меню, загрузки, настройки.** `playlists-store`, `daily`, `source`, `nav`, `layout`, `ui-utils`, `downloads`, `filename`, `settings`, `storage`, `discord`, `updates`, `boot`, `ipc`, `register-core`.
- **Повтор после сбоя и смена источника.** `audit-regressions` проверяет догрузку Волны, кэш плейлистов с одинаковым номером, повтор загрузки «Для тебя» и запись локальных плейлистов.
- **Экономный режим.** `window-activity` проверяет фокус, трей и F5, `wave-canvas` — ограничение кадров, повторное использование буфера и остановку отрисовки, `engine-refresh` — возобновление звука после паузы.
- **Горячие клавиши.** `shortcuts` проверяет модификаторы, совпадение пар, повтор при удержании и чтение событий Windows.
- **Android и совместимость общего кода.** `mobile-bridge`, `mobile-vk`, `mobile-updates`. Запуск тестов общего контракта допустим при Windows-аудите. Разработка и сборка Android на паузе.

Названия выше соответствуют файлам `tests/<имя>.test.ts`. Проверки запускаются через `npm run check`. Установленное приложение проверяет Мориус.
