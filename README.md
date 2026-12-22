# Pipkin

*Market mood, at a glance.* / Piyasanın hâli, bir bakışta.

Kripto ve ABD borsasında ortamın risk almaya ne kadar elverişli olduğunu 0–100 arası, açık formüllü bir skorla gösteren statik sayfa. Fiyat tahmini ya da yatırım tavsiyesi değildir.

## Nasıl çalışır

- `pipeline/config.py`: göstergeler, ağırlıklar, bantlar, veri ve haber kaynakları. Hakkında sayfası da buradan üretilir.
- `pipeline/fetch.py`: ham veri. Hiçbir kaynak API anahtarı istemez.
- `pipeline/score.py`: göstergeler, skor, geçmiş testi.
- `pipeline/news.py`: RSS başlıkları.
- `pipeline/build.py`: hepsini çalıştırır, `site/data/data.json` yazar.
- `site/`: yayımlanan sayfa.
- `.github/workflows/update.yml`: iki saatte bir güncelleyip GitHub Pages'e yayımlar. Elle başlatmak için: `gh workflow run update.yml`.

Pipkin'in kulakları durumu gösterir: ikisi dik uygun, biri kırık temkinli, ikisi inik riskli. Çizimi `site/js/pipkin.js` içindedir.

## Yerelde çalıştırma

```
pip install -r requirements.txt pytest
python -m pytest -q
python -m pipeline.build
python -m http.server 8000 --bind 127.0.0.1 --directory site
```

## Kural değiştirmek

Ağırlık, eşik ya da gösterge değiştirirken geçmiş testine bakıp en iyi sonucu veren ayarı seçme; skor geçmişe uydurulmuş olur. Değişikliği gerekçesiyle yap, testi sonra oku.
