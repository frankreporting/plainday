// VitePress's default theme, in Plainday's colours (style.css). On a phone the home page's picture
// goes between its title and the line under it (OBS-402): the hero's text column gets a copy of the
// picture, which style.css shows only on narrow screens, where it hides the picture's own column. That
// order comes from flexbox in the text column, not `display: contents`, which the directory's review
// flags in any CSS file in the repository (OBS-403).
import DefaultTheme, { VPImage } from "vitepress/theme";
import { useData } from "vitepress";
import { defineComponent, h } from "vue";
import "./style.css";

const PhonePicture = defineComponent({
    name: "PhonePicture",
    setup() {
        const { frontmatter } = useData();
        return () => {
            const image = frontmatter.value.hero?.image;
            if (!image) return null;
            return h("div", { class: "pd-hero-picture" }, [
                h("div", { class: "pd-hero-picture-frame" }, [h(VPImage, { image, class: "pd-hero-picture-src" })]),
            ]);
        };
    },
});

export default {
    extends: DefaultTheme,
    Layout() {
        return h(DefaultTheme.Layout, null, { "home-hero-info-before": () => h(PhonePicture) });
    },
};
