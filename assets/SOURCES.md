# SOLRUSH GT ATELIER · 素材来源

岩壁、林地与路面使用 Poly Haven 的 [CC0 素材](https://polyhaven.com/license)。项目中包含源贴图与法线，单文件发行时压缩为 WebP。可用 tools/fetch.py 重新获取这些贴图。

- [Rock Face 03](https://polyhaven.com/a/rock_face_03) 2K，rock.jpg、rockN.jpg。
- [Forest Ground 04](https://polyhaven.com/a/forest_ground_04) 2K，soil.jpg、soilN.jpg。
- [Asphalt 02](https://polyhaven.com/a/asphalt_02) 2K，road.jpg、roadN.jpg、roadR.jpg。

雪山与天空纹理 `massif.png`、云杉纹理图集 `spruce.png` 使用 ImageGen 生成。山脊、植被、公路、桥梁、隧道、车身、座舱和手套由代码构建。车漆颗粒、金属饰面、内饰皮纹、缝线和仪表使用程序绘制。

座舱与方向盘的遮蔽数据由项目几何烘焙生成，脚本分别见 [cabin-bake.mjs](../tools/cabin-bake.mjs) 和 [wheel-bake.mjs](../qa/wheel-bake.mjs)。
