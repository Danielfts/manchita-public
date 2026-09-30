# Changelog

All notable changes to this project will be documented in this file. See [commit-and-tag-version](https://github.com/absolute-version/commit-and-tag-version) for commit guidelines.

## [0.2.4](https://github.com/Danielfts/manchita/compare/v0.2.3...v0.2.4) (2026-09-30)

### Features

* **explora:** use the new Manchita Explora artwork ([6664f3b](https://github.com/Danielfts/manchita/commit/6664f3b4e0a04ace1239c66e6c1c275816524547))

### Bug Fixes

* **sql:** unlock story 2 for games that finished story 1 before the flag ([6e28a55](https://github.com/Danielfts/manchita/commit/6e28a555deae1bfb66e8935d5d018679a177d30c))
## [0.2.3](https://github.com/Danielfts/manchita/compare/v0.2.2...v0.2.3) (2026-09-29)

### Bug Fixes

* **explora:** make Manchita speak to the student instead of narrating ([560bf87](https://github.com/Danielfts/manchita/commit/560bf879163c0ee769d7dcc2a1cd3158fe8c1818))
## [0.2.2](https://github.com/Danielfts/manchita/compare/v0.2.1...v0.2.2) (2026-09-29)

### Bug Fixes

* **content:** correct Spanish typos in chapter text and the ch2 prompt ([829b045](https://github.com/Danielfts/manchita/commit/829b045eb102baed929e6c9a3377619db64cec63))
## [0.2.1](https://github.com/Danielfts/manchita/compare/v0.2.0...v0.2.1) (2026-09-29)
## [0.2.0](https://github.com/Danielfts/manchita/compare/v0.1.5...v0.2.0) (2026-09-29)

### ⚠ BREAKING CHANGES

* **activity:** backend/sql/activity-views.sql must be run against the
  database before deploying. It adds the app_view column, makes mode nullable
  and backfills QNA/GUIDE/EXPLORE onto view ids. The script is idempotent, so
  re-run it after deploying to sweep rows the old code wrote in between.
  Endpoints are renamed: POST /api/activity/mode-ping becomes view-ping, and
  GET /api/activity/mode-summary[/user] becomes summary[/user].

### Features

* **activity:** track time per view and retire the request-driven tracker ([dbf097d](https://github.com/Danielfts/manchita/commit/dbf097d292c451f61abe1ecd553f9899b461562c))
* **explora:** implement Manchita Explora (story 2, chapters 11-20) ([c585676](https://github.com/Danielfts/manchita/commit/c5856761d68ed6e449003138b4721726bed09bb7))
* update binary file handling and add new PDF documents for narrative guides ([b308fad](https://github.com/Danielfts/manchita/commit/b308fadb7cc735bfc67cfb63a8fc98f543bc47b5))

### Bug Fixes

* **llm:** recover from Azure content-filter rejections instead of dying ([e37e8e4](https://github.com/Danielfts/manchita/commit/e37e8e45839b0c7a1847e6b73a21fc5edb0f8295))
## [0.1.5](https://github.com/Danielfts/manchita/compare/v0.1.4...v0.1.5) (2026-09-14)

### Features

* **admin:** browse AI conversations and export journals and conversations to Excel ([381b4c3](https://github.com/Danielfts/manchita/commit/381b4c31a71671d70f06813d83a8321c5a658ff7))
## [0.1.4](https://github.com/Danielfts/manchita/compare/v0.1.3...v0.1.4) (2026-09-07)

### Bug Fixes

* **journal-detail:** render legacy and malformed concept maps ([50848fc](https://github.com/Danielfts/manchita/commit/50848fc2c3159ac35873885a776caad743d647dc))
## [0.1.3](https://github.com/Danielfts/manchita/compare/v0.1.2...v0.1.3) (2026-09-07)

### Features

* **journals:** let admins browse and read student journals ([17c4602](https://github.com/Danielfts/manchita/commit/17c4602358f74a15ee1a51ae548bb47dcb488132))

### Bug Fixes

* **login:** show specific error messages for login failures ([e5de350](https://github.com/Danielfts/manchita/commit/e5de3502547e9eb1d86da3903142cab1ab8186d7))
## [0.1.2](https://github.com/Danielfts/manchita/compare/v0.1.1...v0.1.2) (2026-09-03)

### Features

* add root build script and commit frontend production environment ([78f1c61](https://github.com/Danielfts/manchita/commit/78f1c615ffdcc6994274fcc136e7f9fee2623169))
* **user-admin:** add fuzzy search, sortable headers and first/last paging ([5f55634](https://github.com/Danielfts/manchita/commit/5f5563482ac65b7627f54b1098b8e1c34cca5744))
* **user-admin:** add mass password rotation with one-time credential export ([e9e3f37](https://github.com/Danielfts/manchita/commit/e9e3f379f1d45136b9e83223a950bca2bd21f3ae))
* **user-admin:** let ROOT/ADMIN edit themselves, align UI with role rules ([937f516](https://github.com/Danielfts/manchita/commit/937f51685943cfa3d9e45962330f9d0f3ce3335b))
* **user:** add bulk password rotation endpoint ([f304c7d](https://github.com/Danielfts/manchita/commit/f304c7daef41624c4645c58bc62f223e88e993c3))
* **user:** paginate and sort users server-side, stop leaking hashes ([2e47b36](https://github.com/Danielfts/manchita/commit/2e47b36f6d485e6707d269f0bc640c55b840c56f))
* **user:** protect the ROOT account and forbid self-deletion ([d6a16cb](https://github.com/Danielfts/manchita/commit/d6a16cbbaf1e46a9084607bfb8ac99e69e5ff88a))

### Bug Fixes

* **user-admin:** allow the seeded semester-0 ROOT account to be self-edited ([2ab9f6d](https://github.com/Danielfts/manchita/commit/2ab9f6d6b36b2eee91cf24613ed0575afe6bf48c))
## [0.1.1](https://github.com/Danielfts/manchita/compare/v0.1.0...v0.1.1) (2026-09-03)

### Features

* add Mermaid AI skills instructions for diagram creation and editing ([de5a182](https://github.com/Danielfts/manchita/commit/de5a1827cb439922af919a2adace5f11b54e93ef))
* display app version in credits footer ([0067a90](https://github.com/Danielfts/manchita/commit/0067a90d410bb0e67fb157316959f587458bf1bb))
## 0.1.0 (2026-09-03)

### Features

* add activity log view accessible from profile ([03dd3bb](https://github.com/Danielfts/manchita/commit/03dd3bbcb0c4b2929c4fa25b8e55c9b6fe0a2378))
* Add role to dto ([eec30a9](https://github.com/Danielfts/manchita/commit/eec30a9a0c79c9c78a838b7322ec58423089b3ce))
* Add root password support ([599f171](https://github.com/Danielfts/manchita/commit/599f171a594141d2ca0017cbdc415c6a1d854f33))
* Added findall method and added docs ([7a03cdb](https://github.com/Danielfts/manchita/commit/7a03cdb64768a084c02a5b7994b2aa097bf1cf85))
* Added id to dto ([113945a](https://github.com/Danielfts/manchita/commit/113945a47ed27fc2f9c396bcac715848b48920c6))
* added role attribute ([fdbe928](https://github.com/Danielfts/manchita/commit/fdbe9280d3b10c8c3cbc79220c84fd378664d81d))
* Added role claim in jwt ([976c47a](https://github.com/Danielfts/manchita/commit/976c47a65435f10cc2a22dd896aece0a25d8fdb0))
* added support for different stories ([a09b3eb](https://github.com/Danielfts/manchita/commit/a09b3eb52586a581528e5ae5a81f107103b58e05))
* AI scaffold of user admin panel ([3bad54e](https://github.com/Danielfts/manchita/commit/3bad54e0ceac1816285637c20008b3d5418a4c3d))
* cascade user deletes, enforce password strength, allow admin resets ([45bf6fa](https://github.com/Danielfts/manchita/commit/45bf6fa38811c192e6d890ef02e30ae0905da836))
* **chapter2Graph:** implement word count validation and enhance justification feedback ([2c9d6c5](https://github.com/Danielfts/manchita/commit/2c9d6c500c839a21713c039825d23fea4841cd37))
* **chapter3Graph:** add strategy aggregation and validation feedback ([33efb61](https://github.com/Danielfts/manchita/commit/33efb61692e496e6a846f7b7d2d5fc5d64eae414))
* **chapter4Graph:** enhance conceptMap description with detailed formatting requirements ([40aa947](https://github.com/Danielfts/manchita/commit/40aa9477c874de5909591484662f66a1036fd3fc))
* **chapter4Graph:** enhance topic connection prompts with valid connection count and instructions ([f1cc8bf](https://github.com/Danielfts/manchita/commit/f1cc8bfbdfaf413596eda25490c3c62e59f4fe04))
* display role in profile ([0777c2c](https://github.com/Danielfts/manchita/commit/0777c2c00181a501a048ec8ebbb91208ca09797e))
* **docs:** add Copilot instructions for build, test, and architecture overview ([ad6bd05](https://github.com/Danielfts/manchita/commit/ad6bd05dbcbaf893d745ac54d67b13f56defb88d))
* **frontend:** go to next chapter after completion modal accept ([c111e29](https://github.com/Danielfts/manchita/commit/c111e2906330f8110052883b7fa59765d4ab75d6))
* **game:** gate chapter completion behind user confirmation ([ddf9e59](https://github.com/Danielfts/manchita/commit/ddf9e59f8bd34fb8069dd0c69187ceb5599ed26e))
* **generate-mass-users-csv:** add XLSX export for user credentials alongside CSV ([1f1c4ce](https://github.com/Danielfts/manchita/commit/1f1c4ceebce55e127d4b8abc3f273b30ae09d81a))
* **generate-mass-users-csv:** modify ldapUsername generation to include group condition ([5b7acc3](https://github.com/Danielfts/manchita/commit/5b7acc3172f4c036a8037d3ac86fba237c233ff2))
* **gitignore:** add scripts/node_modules/ to .gitignore ([de6a274](https://github.com/Danielfts/manchita/commit/de6a274eb7dd9b8bf7d32e01a720fcc881abf8fb))
* give root role to root user ([6ca8ca8](https://github.com/Danielfts/manchita/commit/6ca8ca8a41518dec4124f8b61658d4881f3c084f))
* **journal-detail:** enhance journal entry handling with Mermaid support and improve data structure ([21bdb99](https://github.com/Danielfts/manchita/commit/21bdb99d738230b0eac1fdc359e153ec8783647d))
* made user admin panel functional ([fc654f6](https://github.com/Danielfts/manchita/commit/fc654f600e30df08fac68394719bf3bd31fbc0c1))
* mode-aware continuous activity tracking ([dd7a851](https://github.com/Danielfts/manchita/commit/dd7a8517b7abe2fed21ab849faa890054c62ea65))
* provide user service to get all users ([9bc3ff2](https://github.com/Danielfts/manchita/commit/9bc3ff29043c7b1bad249831d2a5ab7a6aa6266f))
* restrict auto-generate functionality to admin users ([40b3c65](https://github.com/Danielfts/manchita/commit/40b3c65c30337052d3757a3dfc5596e182a36e7e))
* root user seeding ([5caaa12](https://github.com/Danielfts/manchita/commit/5caaa125e99c27dc084112639474b9854acacccd))
* scaffold user admin component ([b03d472](https://github.com/Danielfts/manchita/commit/b03d472242cf504811d4ba54367a9db52282c7cb))
* scaffold user service ([b7ae2dd](https://github.com/Danielfts/manchita/commit/b7ae2dd1e5d40e63a730b07ab54caa5f68fb00fc))
* Show loading informatin ([bb9599d](https://github.com/Danielfts/manchita/commit/bb9599d27baf5a6e166c89b99d430663aee614b6))
* show user admin button when relevant ([b13141a](https://github.com/Danielfts/manchita/commit/b13141abda4ba6aaa1b72c68902a6933ce1a9cd6))
* update mass user generation to use new date and reduce group count ([e846e84](https://github.com/Danielfts/manchita/commit/e846e848723a77d13bffdaffed7eecc7213f62a0))
* **user-admin:** add CSV bulk user import and template generator ([449d548](https://github.com/Danielfts/manchita/commit/449d5488bad7bb54d378167155a47d9fab42f4e4))

### Bug Fixes

* adapt to change in tag propagation api ([2642cda](https://github.com/Danielfts/manchita/commit/2642cda3917203cd9e95e5463107a7bc4e6960b0))
* Add  default reaction to interactions ([e0be1b0](https://github.com/Danielfts/manchita/commit/e0be1b025d60bba0182ffe62fb69207d685044e0))
* added injection provider ([4a02c6d](https://github.com/Danielfts/manchita/commit/4a02c6d4b7c0902d1a7f93ac975c7f0d19eca6fa))
* Added uuid validation pipe ([c1542b5](https://github.com/Danielfts/manchita/commit/c1542b58cf7bf897facc6057a85b6b0e647c0c16))
* allow empty prompts ([7db179d](https://github.com/Danielfts/manchita/commit/7db179d58a9866ddd50476b4de3bfce8167fce9b))
* allow unused variables with pattern ^_ ([4309a9c](https://github.com/Danielfts/manchita/commit/4309a9cc7b11b4f3066bf9c8782b5f22c1e4d2af))
* angular theming ([4cd244c](https://github.com/Danielfts/manchita/commit/4cd244c3ecfdd0702b21a61548582ed1086138e3))
* auth bug ([4439348](https://github.com/Danielfts/manchita/commit/443934861cb8242fd6b6022243983624f00c80b0))
* broken method from point system changes ([95c8dd8](https://github.com/Danielfts/manchita/commit/95c8dd86b63d9920fbad2e21393a06c0d5b8eb20))
* bug causing unexpected redirect ([9cd025b](https://github.com/Danielfts/manchita/commit/9cd025bab009f49b38970bedb1a31466cf2c8303))
* bug displaying bubles ([eaaff20](https://github.com/Danielfts/manchita/commit/eaaff20de119a600842cfd77550b672b41bc7703))
* bug in attribute casing ([1a7fe25](https://github.com/Danielfts/manchita/commit/1a7fe259ce1cbc913dd2f786f299be3c9ee023ab))
* bug in new chat and ellipsis in sidebar ([cc0616c](https://github.com/Danielfts/manchita/commit/cc0616cfa6d2691d1193e5b085936f41b7fd3998))
* bug in prompt handling ([34e17c6](https://github.com/Danielfts/manchita/commit/34e17c6e6c18bf2a2f4403fef1f9593f524750d7))
* bug in reactivity ([361540d](https://github.com/Danielfts/manchita/commit/361540d1d34a4cc2a6ea68478078033b8ff34940))
* bug in stepper setup ([5b76759](https://github.com/Danielfts/manchita/commit/5b76759ee94fb1144935d064cd863f4016295e17))
* bug that allowed spamming messages ([9597fdf](https://github.com/Danielfts/manchita/commit/9597fdf3ff089be07456936a222cf8190c19ce86))
* bug that broke llm feedback ([8bfb403](https://github.com/Danielfts/manchita/commit/8bfb4031e8b31f2aaee03e2d7559090fba3a967a))
* bugs in state management ([f8a0119](https://github.com/Danielfts/manchita/commit/f8a0119f7421acb1a9e05515993863c7a0a64a2a))
* change deprecated method ([c353e5b](https://github.com/Danielfts/manchita/commit/c353e5b204909845c8cd05a0180b1d34c07c1abe))
* check user in db after token validation ([5338358](https://github.com/Danielfts/manchita/commit/533835872262612ec85d08e68fa1e26cba57396c))
* cleanup of prompt ([9ead2d5](https://github.com/Danielfts/manchita/commit/9ead2d588635b054a1eb6c9d951c3108903fa830))
* Convert to arrow function ([e2229f1](https://github.com/Danielfts/manchita/commit/e2229f1750da189b2f1be75c788dcd1437ecd4e5))
* Correct API URL scheme in development environment configuration ([4d3b8ea](https://github.com/Danielfts/manchita/commit/4d3b8eadfcc725f1124174acf23146be0284f250))
* create chat with null name ([3e57f8b](https://github.com/Danielfts/manchita/commit/3e57f8b20a9cdcf744fae895f869e1786146c05e))
* display chat names correctly ([6f85df1](https://github.com/Danielfts/manchita/commit/6f85df1dd558d669d738672d4963db889162f767))
* Display of message types ([d32bcfe](https://github.com/Danielfts/manchita/commit/d32bcfe1fa85719e7975a1cc9b797228c0a05cf2))
* don't stream rewrite messages ([188ec7a](https://github.com/Danielfts/manchita/commit/188ec7ac1aba42b91e3e6fb716d87657ea268be5))
* elusive bug in attempt selecting ([e4d489b](https://github.com/Danielfts/manchita/commit/e4d489b12daa91b09830a94e33bfb104922522bf))
* enable saving of new chats ([2fefb61](https://github.com/Danielfts/manchita/commit/2fefb61d00a84fda1cc4742f6cf14bee7a63d699))
* Filter empty interactions ([a641e14](https://github.com/Danielfts/manchita/commit/a641e140a61429f1c0f4541486cc707d041df10c))
* forbid root user creation ([2a1794e](https://github.com/Danielfts/manchita/commit/2a1794e5880e16677ef0ba204afa12fd45dfb73e))
* handle scores globally ([15edc62](https://github.com/Danielfts/manchita/commit/15edc6235c22ee4c55f1b72b084200df1096d469))
* handling of locked chapters ([80cc13f](https://github.com/Danielfts/manchita/commit/80cc13f2c001d4b569bbf835b87791785451a321))
* hardcoded landscape asset folder ([405765e](https://github.com/Danielfts/manchita/commit/405765ed66e89d6b1986671ba10885917ad84e7e))
* improve error handling ([bb26103](https://github.com/Danielfts/manchita/commit/bb261030faa25a1109e19a0eff483fe4795063ac))
* improve styling ([e75a142](https://github.com/Danielfts/manchita/commit/e75a142eb94152fc0539594772f35aceeabd44e5))
* improve type safety ([fcd27d0](https://github.com/Danielfts/manchita/commit/fcd27d0b2ab603dc79cfbf86b59d2f33dc6c8910))
* Improved typing ([8315210](https://github.com/Danielfts/manchita/commit/8315210d7d18d27476c3e8e8106c745e8c0fe9a8))
* Include correct component ([a616848](https://github.com/Danielfts/manchita/commit/a6168484ad50704e1b9a6599940bdd620394bfee))
* incorrect method call ([e74f521](https://github.com/Danielfts/manchita/commit/e74f521d7c80f603c6b2105c86924eb78fbe124b))
* Incorrect routing ([6ec19ef](https://github.com/Danielfts/manchita/commit/6ec19ef4f9113041be9441055bb5cd8b2a5d97fc))
* keep track of topics ([4edf88c](https://github.com/Danielfts/manchita/commit/4edf88c08b40600799ee078c1d5be31e25db07ae))
* layout issues ([3bd91f7](https://github.com/Danielfts/manchita/commit/3bd91f72aae829c587d9a68131cf73aa3d745409))
* Let complete string pass through ([717c518](https://github.com/Danielfts/manchita/commit/717c518edc81a2c31f5b2bdd0729662ada559981))
* minor fix ([1f58949](https://github.com/Danielfts/manchita/commit/1f58949ad88b59a144d4861f9979029188ae5d2a))
* missing initial value ([ce1cd0c](https://github.com/Danielfts/manchita/commit/ce1cd0cf2cff70a4958cfc7fb2f81ba6588db8e3))
* only add relevant chapters ([fcf3679](https://github.com/Danielfts/manchita/commit/fcf367999d7d758d3d6447593fab69cbd9d17ce0))
* Only allow users to modify their game data ([1097727](https://github.com/Danielfts/manchita/commit/1097727ef6f13bb27cd3bf21c351e5cbc79bdd72))
* overflow styling issue ([c16f267](https://github.com/Danielfts/manchita/commit/c16f26786bc45e293f070b1fd94cd307afabc9e1))
* refresh chapter chats every time ([d14320c](https://github.com/Danielfts/manchita/commit/d14320c3aa3e367dd6cf3470b5ed9240999acdb9))
* remove skipjwt ([900ab1d](https://github.com/Danielfts/manchita/commit/900ab1de7f0ea9f650ef54beef84af050afb6acf))
* responsiveness of sidebar ([ef14324](https://github.com/Danielfts/manchita/commit/ef14324c7133fa0afb1838a41b773a6285c5a7c2))
* route for nav items ([19b8f01](https://github.com/Danielfts/manchita/commit/19b8f01bc4e8cf34d723ea714927bd7766580429))
* routing to game component ([fafb132](https://github.com/Danielfts/manchita/commit/fafb132a236669614b49b8373d2907af36b0c11f))
* specify the model ([95e31e4](https://github.com/Danielfts/manchita/commit/95e31e4f4f233f2b878701f68132540b4a2186a9))
* streamline tool calling ([dd514be](https://github.com/Danielfts/manchita/commit/dd514be451d0c2be4383fb4b70643333e2a19967))
* styles ([a0e5438](https://github.com/Danielfts/manchita/commit/a0e5438c65c9f8db883a88c2f9ed5a842019ab0f))
* Styling ([7cd1db4](https://github.com/Danielfts/manchita/commit/7cd1db42d2bf120193d0e7565994f132e0a78d8c))
* styling inside bubbles ([13b217b](https://github.com/Danielfts/manchita/commit/13b217b748d57a1efbedb03a70ca3bfbf7d31b6a))
* titlecase in user name ([4e3e1f3](https://github.com/Danielfts/manchita/commit/4e3e1f32647a438698a8d6bd652cddd35f8772d9))
* typing ([4316c6a](https://github.com/Danielfts/manchita/commit/4316c6aa1cadf4b80ff8d2446dc803c0f9e1a5f0))
* typing issues ([f31bb07](https://github.com/Danielfts/manchita/commit/f31bb07e8be9ff816d5506e45bdb70d9a308bbf0))
* typo ([9b6a103](https://github.com/Danielfts/manchita/commit/9b6a1031b41d8f5f30900837d890d081c6457f51))
* typos ([d761e5d](https://github.com/Danielfts/manchita/commit/d761e5d3bc2c66a5fa0e49157dbc27807092d9cb))
* update sql files ([8365b37](https://github.com/Danielfts/manchita/commit/8365b373f28372dc3231ff87902420cb16cf75a1))
* upgrade langchain dependencies ([41f4443](https://github.com/Danielfts/manchita/commit/41f4443ab473d88994e10b7ef766c6b0adefe467))
* use https api ([dbeb33a](https://github.com/Danielfts/manchita/commit/dbeb33abee697b313c6e04e86f7eb7dad4d5f3a4))
