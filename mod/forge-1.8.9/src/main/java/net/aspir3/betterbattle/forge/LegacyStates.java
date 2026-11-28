package net.aspir3.betterbattle.forge;

import net.aspir3.betterbattle.legacy.LegacyIds;
import net.minecraft.block.Block;
import net.minecraft.block.properties.IProperty;
import net.minecraft.block.state.IBlockState;
import net.minecraft.client.Minecraft;
import net.minecraft.util.BlockPos;

import java.util.HashMap;
import java.util.Map;

/** 1.8.9 block states as modern ones, for saved builds. The mapping itself is LegacyIds.modernState. */
final class LegacyStates {
    private LegacyStates() {}

    @SuppressWarnings({"rawtypes", "unchecked"})
    static String modern(IBlockState state, BlockPos pos) {
        Block block = state.getBlock();
        int meta = block.getMetaFromState(state);
        try {
            // stair shapes and the like are only worked out from the neighbours
            state = block.getActualState(state, Minecraft.getMinecraft().theWorld, pos);
        } catch (Throwable ignored) {
        }
        Map<String, String> props = new HashMap<String, String>();
        for (Object o : state.getProperties().entrySet()) {
            Map.Entry e = (Map.Entry) o;
            IProperty p = (IProperty) e.getKey();
            props.put(p.getName(), p.getName((Comparable) e.getValue()));
        }
        return LegacyIds.modernState(Block.blockRegistry.getNameForObject(block).toString(), meta, props);
    }
}
