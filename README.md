# Ролка-рогалик — Foundry VTT / Pathfinder 2e

Модуль для рогалик-кампании. Готовый босс «Скованный Мясник», независимые контроллеры боссов, редактор случайных событий, GM-only сообщения и сохранение прогресса. Целевая совместимость Foundry VTT 13–14; живой сервер пока не тестировался.

## Установка и обновление

Manifest URL для Foundry Setup → Add-on Modules → Install Module:

    https://github.com/JackRayder/roguelike-campaign/releases/latest/download/module.json

Ссылка работает после первой успешной публикации релиза. Для уже установленной версии без manifest URL: остановить Foundry, сделать резервную копию мира и папки модуля, добавить или изменить только поле manifest в существующем Data/modules/flesh-massacre/module.json (не менять version), затем в Setup → Add-on Modules нажать Check Update и Update. Модуль сохранит прежний ID flesh-massacre, флаги мира и JournalEntry редактора.

**Обязательно:** перенести пользовательские изображения, если их вручную заменяли внутри Data/modules/flesh-massacre, в независимую папку мира (например worlds/ID_мира/assets/) и обновить ссылки на них в сценах/токенах до автоматического обновления. Полный релиз содержит стандартные ресурсы модуля и может их перезаписать.

## Публикация новых релизов

1. Изменить версию в корневом module.json (например 2.1.1 → 2.2.0) и внести изменения в код.
2. Зафиксировать и отправить изменения в основную ветку GitHub.
3. При изменении module.json в основной ветке main workflow запустится автоматически. Также можно выбрать Actions → Publish Foundry module → Run workflow или отправить Git tag vX.Y.Z, совпадающий с версией module.json.
4. Workflow проверит JS и тесты, соберёт полный архив, сформирует module.json с точными URL новой версии и опубликует GitHub Release с двумя вложениями.
5. Проверить вкладку Releases и открыть manifest URL без авторизации; Foundry должна увидеть новую версию. Не нажимать обновление в рабочем мире без резервной копии и предварительного тестирования.

Для публикации используется GITHUB_TOKEN, который GitHub выдаёт самому workflow. Секреты и личные токены не требуются. Повторный запуск для уже выпущенного тега остановится без перезаписи; исправление публикуется с новой версией.

## Локальная сборка (без публикации)

    node --test tests/*.test.mjs
    python3 tools/build_release.py

Результат: dist/module.json и dist/flesh-massacre.zip. В ZIP файл module.json находится в корне; это пакет для Foundry, а не патч поверх старого модуля. При ручном извлечении создайте папку Data/modules/flesh-massacre и распакуйте содержимое прямо в неё.

Схема расширения боссов: bosses/README_RU.md, редактора: scripts/editor/README_RU.md.
Инструкция по игре: README_RU.md.

Не добавляйте в публичный GitHub данные своего мира (персонажей, сохранения, приватный сюжет, события, пароли/токены). Код механик, стандартные изображения и документация в этом репозитории публичны.


### Pilgrim's vows (v2.3.0)

With undead integration enabled, select only the vampire rogue's token as GM and run
`await game.modules.get("flesh-massacre")?.api?.undead?.installVows();`
to grant two one-action abilities and reusable player macros. The character spends 20 necroenergy per vow; only one vow at a time, lasting the activation round and the next two rounds. Feeding is blocked during the vow. A visible effect tracks progress. Attack vow: two successful, targeted Sneak Attack damage rolls, 2d6 spirit damage on the second (doubled on a critical hit); this bonus is applied separately by the module. Defense vow: two hostile missed/critically missed attacks, temporary HP equal to 2d6 + level through PF2e TempHP, expiring at combat end. Roll damage from each attack card immediately, not out of order. See the Russian guide for details and limitations.

## Музыкальная библиотека (v2.4.0)

После обновления и входа активного GM модуль автоматически создаёт шесть штатных плейлистов Foundry: Персонажи, Боссы, Боевые композиции, Атмосфера и локации, Сюжетные события, Звуковые эффекты. В «Рогалик — Персонажи» доступна тема Абдула Альхазреда «Ветры вечности» (версия с пустынным ветром). Все треки загружаются из локальных MP3 модуля; автоматического воспроизведения при входе нет. Синхронизация не изменяет существующие пользовательские плейлисты, параметры громкости, повтор, имена и пути треков.

Штатная вкладка Playlists позволяет запускать или останавливать музыку; привязку к сцене можно настроить штатными средствами Foundry. API для макросов активного GM:

    const music = game.modules.get("flesh-massacre").api.music;
    await music.sync();   // создать отсутствующие треки и плейлисты
    await music.play("abdul-alhazred-theme");
    await music.stop("abdul-alhazred-theme");
    await music.switchTo("abdul-alhazred-theme"); // плавная смена только музыкальных треков модуля

API `music.list()` возвращает каталог для будущих интеграций с энкаунтерами. Автоматическая смена при конкретной фазе боя не настроена: она требует назначения музыкальных треков конкретным фазам. Описание расширения — audio/README.md.

### v2.4.5 — бесшовные личные темы

Все четыре утверждённые композиции заменены бесшовными версиями по прежним путям и ID. При первом входе активного GM повтор один раз включается для существующих штатных треков; новые получают его при создании. Последующие ручные изменения повтора, имён и громкости сохраняются. Пользовательские файлы и плейлисты не изменяются. Воспроизведение запускается вручную.

### v2.4.3 — личная тема зомби-чародея

В плейлист «Рогалик — Персонажи» добавлена «Зомби-чародей — Из грязи в боги (Пробуждение бури)» (2 минуты, с атмосферой надвигающейся грозы и бурей на кульминации). ID для музыкального API: `zombie-sorcerer-theme`. Добавляется автоматически при входе активного GM без дубликатов.

### v2.4.2 — личная тема вампира-плута

В плейлист «Рогалик — Персонажи» добавлена «Вампир-плут — Обет паломника (У костра)» (2 минуты, с атмосферой ночного привала). ID для музыкального API: `vampire-rogue-theme`. Добавляется автоматически при входе активного GM без дубликатов.

### v2.4.1 — новая личная тема

В плейлист «Рогалик — Персонажи» добавлена «Вампирша-магус — Вальс алых сумерек» (Empty Halls, с эхом шагов; 2 минуты). ID для музыкального API: `vampire-magus-theme`. После обновления и входа активного GM трек добавляется в существующий плейлист автоматически, без дубликатов.
