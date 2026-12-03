# Chess960 · Stockfish

Небольшое Android-приложение для игры в шахматы Фишера (Chess960) против Stockfish.

## Что есть в приложении

- Новая партия со случайной начальной расстановкой из всех 960 позиций Шарнагла.
- Ты играешь белыми, Stockfish — чёрными.
- Ползунок целевого Elo. Диапазон подхватывается из параметров самого движка.
- Поддержка рокировки Chess960, превращения пешки, мата, пата, троекратного повторения, правила 50 ходов и недостаточного материала.
- Отмена последней пары ходов.
- После первой загрузки движок хранится в данных приложения и может работать без интернета.

## Движок

Используется Stockfish 19 Lite, single-threaded WebAssembly. Он запускается локально в Web Worker внутри WebView. Ходы и позиции остаются на устройстве; сервер для игры не нужен.

При первом запуске приложение загружает два официальных файла Stockfish 19.0.1 из npm CDN (примерно 1,8 МБ суммарно) и проверяет SHA-256 перед использованием. Далее скачанные файлы кэшируются в каталоге приложения.

Ползунок задаёт целевой Elo через UCI-параметры `UCI_LimitStrength` и `UCI_Elo`. Это ориентир, а не гарантированная турнирная оценка: фактическая сила зависит от устройства и времени расчёта на ход.

## Сборка APK

### Через Android Studio

1. Открой папку `chess960-app` в Android Studio.
2. Дождись синхронизации Gradle.
3. Установи Android SDK Platform 35 и Build Tools 35.0.0, если Android Studio попросит.
4. Выбери **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
5. APK появится здесь: `app/build/outputs/apk/debug/app-debug.apk`.

### Через терминал Linux

Нужны JDK 17 или новее, Gradle 8.9 и Android SDK Platform 35 с Build Tools 35.0.0.

```bash
cd chess960-app
gradle assembleDebug
```

Готовый APK: `app/build/outputs/apk/debug/app-debug.apk`.

В проект добавлен workflow `.github/workflows/build-apk.yml`: после загрузки проекта в GitHub он соберёт debug APK и опубликует его как Actions artifact.

## Установка

Для установки debug APK включи разрешение на установку приложений из выбранного источника и открой `app-debug.apk`.

При самом первом запуске нужен интернет для загрузки движка. Если загрузка не удалась, приложение покажет кнопку повтора. После успешной загрузки сеть для игры не требуется.

## Структура

```text
app/src/main/
├── AndroidManifest.xml
├── java/com/ivan/chess960/
│   ├── MainActivity.java
│   ├── EngineAssets.java
│   └── LocalWebServer.java
└── assets/www/
    ├── index.html
    ├── styles.css
    └── app.js
```

- `MainActivity` — Android WebView-оболочка и экран первой загрузки.
- `EngineAssets` — загрузка и проверка контрольных сумм движка.
- `LocalWebServer` — локальная раздача файлов WebView и Worker с localhost-origin.
- `app.js` — генерация Chess960, UCI-обмен, доска и управление партией.

## Лицензии

Исходный код приложения находится в этом репозитории. Движок Stockfish является отдельным компонентом под GNU GPL v3. См. `THIRD_PARTY_NOTICES.md` и `Stockfish-GPL-3.0.txt`.
