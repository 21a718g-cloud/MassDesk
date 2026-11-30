# Office catalog test sources

Massgrave and contributors published the Office C2R links page under Creative Commons Attribution 4.0 International. The upstream notice is included in [LICENSE-CC-BY-4.0.txt](LICENSE-CC-BY-4.0.txt). The archived HTML is inert test data. The tests decompress and parse it locally. [License](https://creativecommons.org/licenses/by/4.0/) · [Upstream source](https://github.com/massgravel/massgrave.dev)

| File | Origin and modifications | SHA-256 of original HTML |
| --- | --- | --- |
| `current-office.html.gz` | Unmodified server-rendered [Docusaurus page](https://massgrave.dev/office_c2r_links), compressed for storage. Matching [catalog source revision](https://github.com/massgravel/massgrave.dev/blob/9673938039f8ec4ad5aa4233685d45c72588ec8c/docs/office_c2r_links.md). | `5c228b8f95024a40d62f9ee2585d55a1ececebb4a20f478a501d31cde2aba691` |
| `legacy-office.html.gz` | Unmodified [Pandoc HTML at commit 497ddb1](https://raw.githubusercontent.com/massgravel/massgrave.dev/497ddb117861b095fff093b0afb840b72e64aaa3/_site/office_c2r_links.html), compressed for storage. | `de46e04d4022912584c80db285e89f43c7075550a66d5f6e864ee06cbcadc2c3` |

The current document has 11,565 media anchors in 264 tables across 44 locales. The legacy document has 9,668 anchors. Its Serbian Latin CS section labels one offline Office 2013 O365HomePremRetail image with a Serbian Latin RS URL. The page notes that the file itself is CS. The test expects 9,667 selectable variants plus one withheld URL with both locales and the source note. A further 541 labeled cells have no media or resolvable SKU.

`docusaurus.html` contains shortened English, Bulgarian and Hindi source sections, with the optional closing table and tab tags omitted as in the original. `pandoc.html` contains two reduced source tables. `channels.html` copies the English Project 2016 row and adds a synthetic Volume SKU to test channel identity. These excerpts have been reserialized and stripped of unrelated rows, columns or sections. The synthetic row provides test data only. `invalid.html` is an independently written unsupported example.
