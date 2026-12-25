package midump;
import com.google.gson.*;
import java.lang.reflect.*;
import java.nio.file.*;
import java.util.*;
import net.minecraft.core.*;
import net.minecraft.core.registries.*;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.item.*;
import net.minecraft.world.level.block.*;
import net.minecraft.world.level.block.entity.*;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.material.Fluid;
import net.minecraft.world.level.EmptyBlockGetter;
import net.neoforged.bus.api.IEventBus;
import net.neoforged.fml.common.Mod;
import net.neoforged.neoforge.data.event.GatherDataEvent;
import aztech.modern_industrialization.*;
import aztech.modern_industrialization.machines.*;
import aztech.modern_industrialization.machines.gui.*;
import aztech.modern_industrialization.machines.multiblocks.*;
import aztech.modern_industrialization.materials.*;
import aztech.modern_industrialization.compat.rei.machines.ReiMachineRecipes;

@Mod("midump")
public class Dump {
  static Path OUT = Path.of(System.getProperty("midump.out"));
  static Gson G = new GsonBuilder().setPrettyPrinting().disableHtmlEscaping().serializeNulls().create();
  public Dump(IEventBus bus){  }
  static void w(String n, JsonElement e) throws Exception { Files.writeString(OUT.resolve(n+".json"), G.toJson(e)); System.out.println("DUMPED "+n); }

  static JsonElement ser(Object o, int d, IdentityHashMap<Object,Boolean> seen){
    if(o==null) return JsonNull.INSTANCE;
    if(o instanceof Number n) return new JsonPrimitive(n);
    if(o instanceof Boolean b) return new JsonPrimitive(b);
    if(o instanceof String||o instanceof Character||o instanceof ResourceLocation) return new JsonPrimitive(o.toString());
    if(o instanceof Enum<?> e) return new JsonPrimitive(e.name());
    if(o instanceof Component c) return new JsonPrimitive(c.getString());
    if(o instanceof Item i) return new JsonPrimitive(BuiltInRegistries.ITEM.getKey(i).toString());
    if(o instanceof Block i) return new JsonPrimitive(BuiltInRegistries.BLOCK.getKey(i).toString());
    if(o instanceof Fluid i) return new JsonPrimitive(BuiltInRegistries.FLUID.getKey(i).toString());
    if(o instanceof BlockState i) return new JsonPrimitive(i.toString());
    if(o instanceof BlockPos p) return new JsonPrimitive(p.getX()+","+p.getY()+","+p.getZ());
    if(o instanceof ItemStack s) return new JsonPrimitive(s.toString());
    if(o instanceof Optional<?> p) return ser(p.orElse(null),d,seen);
    if(o instanceof HatchFlags f){ JsonArray a=new JsonArray(); f.values().stream().map(t->String.valueOf(t.id())).sorted().forEach(a::add); return a; }
    if(o instanceof SimpleMember m) return new JsonPrimitive(m.getPreviewState().toString());
    if(d<=0) return new JsonPrimitive("<depth "+o.getClass().getSimpleName()+">");
    if(o.getClass().isArray()){ JsonArray a=new JsonArray(); for(int i=0;i<Array.getLength(o);i++) a.add(ser(Array.get(o,i),d-1,seen)); return a; }
    if(seen.containsKey(o)) return new JsonPrimitive("<ref "+o.getClass().getSimpleName()+">");
    seen.put(o,true);
    try {
      if(o instanceof Map<?,?> m){ JsonObject j=new JsonObject(); for(var e:m.entrySet()){ JsonElement k=ser(e.getKey(),2,seen); j.add(k.isJsonPrimitive()?k.getAsString():k.toString(), ser(e.getValue(),d-1,seen)); } return j; }
      if(o instanceof Iterable<?> m && !(o instanceof Path)){ JsonArray a=new JsonArray(); for(Object e:m) a.add(ser(e,d-1,seen)); return a; }
      Class<?> c=o.getClass(); String n=c.getName();
      if(n.contains("$$Lambda")||c.isHidden()) return new JsonPrimitive("<lambda>");
      if(!n.startsWith("aztech.")) return new JsonPrimitive("<"+n+"> "+safe(o));
      if(o instanceof BlockEntity) return new JsonPrimitive("<be>");
      JsonObject j=new JsonObject(); j.addProperty("_class", n.substring(n.lastIndexOf('.')+1));
      for(Class<?> k=c;k!=null&&k.getName().startsWith("aztech.");k=k.getSuperclass()) for(Field f:k.getDeclaredFields()){
        if(Modifier.isStatic(f.getModifiers())||f.getName().startsWith("this$")) continue;
        try{ f.setAccessible(true); j.add(f.getName(), ser(f.get(o),d-1,seen)); }catch(Throwable t){ j.addProperty(f.getName(),"<err "+t+">"); }
      }
      return j;
    } catch(Throwable t){ return new JsonPrimitive("<err "+t+">"); } finally { seen.remove(o); }
  }
  static JsonObject fields(Object o,int d){ JsonObject j=new JsonObject(); for(Class<?> k=o.getClass();k!=null&&k.getName().startsWith("aztech.");k=k.getSuperclass()) for(Field f:k.getDeclaredFields()){ if(Modifier.isStatic(f.getModifiers())) continue; try{ f.setAccessible(true); j.add(f.getName(),ser(f.get(o),d)); }catch(Throwable t){} } return j; }
  static String safe(Object o){ try{ String s=o.toString(); return s.length()>200?s.substring(0,200):s; }catch(Throwable t){ return "?"; } }
  static JsonElement ser(Object o,int d){ return ser(o,d,new IdentityHashMap<>()); }
  static Object field(Object o,Class<?> c,String n) throws Exception { Field f=c.getDeclaredField(n); f.setAccessible(true); return f.get(o); }

  void go(GatherDataEvent ev){
    try { run(); } catch(Throwable t){ t.printStackTrace(); }
  }
  static JsonObject statics(Class<?> c,int d) throws Exception { JsonObject j=new JsonObject(); for(Field f:c.getDeclaredFields()) if(Modifier.isStatic(f.getModifiers())) try{ f.setAccessible(true); j.add(f.getName(),ser(f.get(null),d)); }catch(Throwable t){ j.addProperty(f.getName(),"<err "+t+">"); } return j; }

  static JsonElement fuels(Object m) throws Exception { JsonObject j=new JsonObject(); var k=(aztech.modern_industrialization.machines.components.FluidItemConsumerComponent.EUProductionMap)m; j.addProperty("standardFuels",k.isStandardFuels()); if(!k.isStandardFuels()){ JsonObject a=new JsonObject(); for(Object v:k.getAllAccepted()) a.addProperty(ser(v,1).getAsString(),k.getEuProduction(v)); j.add("accepted",a);} return j; }
  void run() throws Exception {
    MIItem.ITEM_DEFINITIONS.values().forEach(aztech.modern_industrialization.definition.ItemDefinition::onRegister);
    try{ var im=Class.forName("aztech.modern_industrialization.nuclear.FluidNuclearComponent").getDeclaredMethod("init"); im.setAccessible(true); im.invoke(null);}catch(Throwable t){ t.printStackTrace(); }
    JsonObject blocks=new JsonObject();
    for(Block b:BuiltInRegistries.BLOCK){ var id=BuiltInRegistries.BLOCK.getKey(b); if(!id.getNamespace().equals(MI.ID)) continue;
      JsonObject j=new JsonObject(); BlockState s=b.defaultBlockState();
      j.addProperty("class", b.getClass().getName().replace("aztech.modern_industrialization.",""));
      j.addProperty("destroyTime", b.defaultDestroyTime()); j.addProperty("explosionResistance", b.getExplosionResistance());
      j.addProperty("light", s.getLightEmission()); j.addProperty("friction", b.getFriction());
      j.addProperty("requiresTool", s.requiresCorrectToolForDrops());
      var st=s.getSoundType(); j.addProperty("sound", st.getPlaceSound().getLocation().toString());
      j.addProperty("mapColor", String.format("#%06x", s.getMapColor(EmptyBlockGetter.INSTANCE,BlockPos.ZERO).col));
      try{ var sh=s.getShape(EmptyBlockGetter.INSTANCE,BlockPos.ZERO); JsonArray bx=new JsonArray(); for(var a:sh.toAabbs()) bx.add(a.toString()); j.add("shape",bx);}catch(Throwable t){}
      j.addProperty("occludes", s.canOcclude());
      JsonObject pr=new JsonObject(); for(var p:s.getProperties()) pr.addProperty(p.getName(), p.getPossibleValues().toString()); j.add("properties",pr);
      j.addProperty("hasItem", b.asItem()!=Items.AIR); if(b.getClass().getName().startsWith("aztech")&&!(b instanceof MachineBlock)) j.add("fields",fields(b,4));
      blocks.add(id.toString(),j); }
    w("blocks",blocks);
    JsonObject items=new JsonObject();
    List<ResourceLocation> order=new ArrayList<>(); MIItem.ITEM_DEFINITIONS.values().stream().sorted(Comparator.comparing(e->e.sortOrder)).forEach(e->order.add(e.getId()));
    Set<ResourceLocation> all=new LinkedHashSet<>(order); for(Item i:BuiltInRegistries.ITEM){ var id=BuiltInRegistries.ITEM.getKey(i); if(id.getNamespace().equals(MI.ID)) all.add(id);}    
    for(var id:all){ Item i=BuiltInRegistries.ITEM.get(id); JsonObject j=new JsonObject(); var c=i.components();
      j.addProperty("inCreative", order.contains(id));
      j.addProperty("class", i.getClass().getName().replace("aztech.modern_industrialization.",""));
      j.addProperty("isBlock", i instanceof BlockItem);
      j.addProperty("maxStack", i.getDefaultMaxStackSize());
      JsonObject cj=new JsonObject(); for(var tc:c){ String k=tc.type().toString(); if(k.equals("minecraft:lore")||k.equals("minecraft:enchantments")||k.equals("minecraft:repair_cost")||k.equals("minecraft:max_stack_size")) continue; if(k.equals("minecraft:attribute_modifiers")&&((net.minecraft.world.item.component.ItemAttributeModifiers)tc.value()).modifiers().isEmpty()) continue; if(k.equals("minecraft:attribute_modifiers")){ JsonArray a=new JsonArray(); for(var m:((net.minecraft.world.item.component.ItemAttributeModifiers)tc.value()).modifiers()) a.add(m.attribute().unwrapKey().get().location()+" "+m.modifier().amount()+" "+m.modifier().operation()+" "+m.slot()); cj.add(k,a); continue; } cj.addProperty(k, safe(tc.value())); }
      j.add("components",cj);
      try{ var am=i.getDefaultAttributeModifiers(i.getDefaultInstance()); if(!am.modifiers().isEmpty()){ JsonArray a=new JsonArray(); for(var m:am.modifiers()) a.add(m.attribute().unwrapKey().get().location()+" "+m.modifier().amount()+" "+m.modifier().operation()+" "+m.slot()); j.add("attributes",a);} }catch(Throwable t){}
      if(!(i instanceof BlockItem) && i.getClass().getName().startsWith("aztech")){ j.add("fields",fields(i,6));}    
      items.add(id.toString(),j); }
    w("items",items);
    JsonObject fl=new JsonObject(); for(var e:MIFluids.FLUID_DEFINITIONS.entrySet()){ var f=e.getValue(); JsonObject j=new JsonObject(); j.addProperty("name",f.getEnglishName()); j.addProperty("color",String.format("#%06x",f.color&0xffffff)); j.addProperty("opacity",f.opacity); j.addProperty("isGas",f.isGas); j.addProperty("texture",f.fluidTexture.name()); j.addProperty("block",BuiltInRegistries.BLOCK.getKey(f.asFluidBlock()).toString()); j.addProperty("bucket",BuiltInRegistries.ITEM.getKey(f.getBucket()).toString()); fl.add(e.getKey().toString(),j);} w("fluids",fl);
    JsonObject mach=new JsonObject();
    for(Block b:BuiltInRegistries.BLOCK) if(b instanceof MachineBlock mb){ JsonObject j=new JsonObject(); String id=BuiltInRegistries.BLOCK.getKey(b).toString();
      try{ MachineBlockEntity be=mb.getBlockEntityInstance(); j.addProperty("class",be.getClass().getSimpleName());
        List<String> h=new ArrayList<>(); for(Class<?> k=be.getClass();k!=MachineBlockEntity.class;k=k.getSuperclass()) h.add(k.getSimpleName()); j.add("hierarchy",ser(h,3));
        j.add("gui",ser(be.guiParams,4)); j.add("inventory",ser(be.getInventory(),6));
        JsonArray gc=new JsonArray(); for(var g:be.guiComponents){ JsonObject x=new JsonObject(); x.addProperty("id",g.getType().id().toString()); try{ x.add("params",ser(g.getParams(),6)); }catch(Throwable t){ x.addProperty("params","<err "+t+">"); } gc.add(x);} j.add("guiComponents",gc);
        JsonArray cc=new JsonArray(); for(var g:be.components) cc.add(ser(g,5)); j.add("components",cc);
        JsonObject dv=new JsonObject(); for(var g:be.components){ if(g instanceof aztech.modern_industrialization.machines.components.EnergyComponent ec) dv.addProperty("energyCapacity",ec.getCapacity()); if(g instanceof aztech.modern_industrialization.machines.components.FluidItemConsumerComponent fc){ dv.addProperty("maxEuProduction",fc.maxEuProduction); dv.add("itemFuels",fuels(fc.itemEUProductionMap)); dv.add("fluidFuels",fuels(fc.fluidEUProductionMap)); } } j.add("derived",dv);
        JsonObject ff=new JsonObject(); for(Class<?> k=be.getClass();k!=MachineBlockEntity.class;k=k.getSuperclass()) for(Field f:k.getDeclaredFields()){ if(Modifier.isStatic(f.getModifiers())) continue; f.setAccessible(true); Object v=f.get(be); if(v instanceof MachineComponent||v instanceof ShapeTemplate) continue; ff.add(f.getName(),ser(v,3)); } j.add("fields",ff);
        try{ JsonArray tt=new JsonArray(); for(Component x:be.getTooltips(Item.TooltipContext.EMPTY)) tt.add(ser(x,1)); j.add("tooltips",tt);}catch(Throwable t){}
      }catch(Throwable t){ j.addProperty("error",t.toString()); t.printStackTrace(); }
      mach.add(id,j); }
    w("machines",mach);
    JsonArray sh=new JsonArray(); for(Field f:ReiMachineRecipes.class.getDeclaredFields()) if(f.getName().equals("multiblockShapes")){ f.setAccessible(true); for(Object o:(Iterable<?>)f.get(null)){ var m=(ReiMachineRecipes.MultiblockShape)o; JsonObject j=new JsonObject(); j.addProperty("machine",m.machine().toString()); j.addProperty("alternative",m.alternative()); j.add("hatchCasing",ser(m.shapeTemplate().hatchCasing,3)); j.add("members",ser(new TreeMap<>(m.shapeTemplate().simpleMembers),4)); j.add("hatches",ser(new TreeMap<>(m.shapeTemplate().hatchFlags),4)); sh.add(j);} }
    { Field f=Class.forName("aztech.modern_industrialization.machines.blockentities.multiblocks.LargeTankMultiblockBlockEntity").getDeclaredField("shapeTemplates"); f.setAccessible(true); ShapeTemplate[] t=(ShapeTemplate[])f.get(null); for(int i=0;i<t.length;i++){ JsonObject j=new JsonObject(); j.addProperty("machine","modern_industrialization:large_tank"); j.addProperty("alternative",String.valueOf(i)); j.add("hatchCasing",ser(t[i].hatchCasing,3)); j.add("members",ser(new TreeMap<>(t[i].simpleMembers),4)); j.add("hatches",ser(new TreeMap<>(t[i].hatchFlags),4)); sh.add(j);} }
    w("multiblock_shapes",sh);
    { JsonObject c=new JsonObject(); net.minecraft.world.level.block.ComposterBlock.bootStrap(); for(var e:net.minecraft.world.level.block.ComposterBlock.COMPOSTABLES.object2FloatEntrySet()) c.addProperty(BuiltInRegistries.ITEM.getKey(e.getKey().asItem()).toString(), e.getFloatValue()); w("compostables",c); }
    { var m=new it.unimi.dsi.fastutil.ints.Int2ObjectOpenHashMap<List<net.minecraft.world.entity.npc.VillagerTrades.ItemListing>>(); for(int i=1;i<6;i++) m.put(i,new ArrayList<>()); MIVillager.init(new net.neoforged.neoforge.event.village.VillagerTradesEvent(m,MIRegistries.INDUSTRIALIST.value()));
      JsonObject tj=new JsonObject(); for(int i=1;i<6;i++){ JsonArray a=new JsonArray(); for(Object l:m.get(i)){ JsonObject x=new JsonObject(); x.addProperty("type",l.getClass().getSimpleName()); for(Field f:l.getClass().getDeclaredFields()) if(!Modifier.isStatic(f.getModifiers())){ f.setAccessible(true); Object v=f.get(l); if(v instanceof net.minecraft.world.item.trading.ItemCost ic){ x.addProperty(f.getName(),BuiltInRegistries.ITEM.getKey(ic.item().value())+" x"+ic.count()); } else x.add(f.getName(),ser(v,3)); } a.add(x);} tj.add("level"+i,a);} w("villager_trades",tj); }
    w("rei",statics(ReiMachineRecipes.class,6));
    JsonObject mats=new JsonObject(); for(var m:MaterialRegistry.getMaterials().values()){ JsonObject j=new JsonObject(); JsonObject p=new JsonObject(); for(var e:m.getParts().entrySet()){ JsonObject x=new JsonObject(); try{ x.addProperty("item",e.getValue().getItemId()); x.addProperty("tag",e.getValue().getTaggedItemId()); x.addProperty("class",e.getValue().getClass().getSimpleName()); }catch(Throwable t){ x.addProperty("err",t.toString()); } p.add(e.getKey().key,x);} j.add("parts",p); JsonObject pr=new JsonObject(); for(var e:((Map<?,?>)field(m,Material.class,"properties")).entrySet()) pr.add(String.valueOf(((JsonObject)ser(e.getKey(),2)).get("name")).replace("\"",""),ser(e.getValue(),4)); j.add("properties",pr); mats.add(m.name,j);} w("materials",mats);
    String P="aztech.modern_industrialization.";
    JsonObject st=new JsonObject();
    for(String c:new String[]{"api.energy.CableTier","machines.models.MachineCasings","machines.init.MIMachineRecipeTypes","machines.components.OverclockComponent","machines.components.CasingComponent","machines.components.LubricantHelper","machines.init.MachineTier","machines.multiblocks.HatchTypes","nuclear.NuclearConstant","nuclear.INuclearComponent","nuclear.NuclearComponent","nuclear.FluidNuclearComponent","nuclear.NeutronBehaviour","pipes.MIPipes","pipes.api.PipeNetworkType","pipes.impl.PipeNetworks","pipes.item.ItemPipeInterface","items.SteamDrillItem","items.SteamDrillFuel","items.diesel_tools.DieselToolItem","items.armor.JetpackItem","items.armor.GraviChestPlateItem","items.armor.MIArmorMaterials","items.PortableStorageUnit","MITags","machines.init.MultiblockHatches","MIComponents","machines.components.UpgradeComponent","materials.part.MIParts"})
      try{ st.add(c,statics(Class.forName(P+c),6)); }catch(ClassNotFoundException e){ st.addProperty(c,"missing"); }
    for(String e:new String[]{"machines.init.MachineTier","materials.property.MaterialHardness","nuclear.NeutronType","nuclear.NuclearFuel","pipes.PipeColor"}) try{ Class<?> c=Class.forName(P+e); if(c.isEnum()){ JsonArray a=new JsonArray(); for(Object k:c.getEnumConstants()){ JsonObject j=new JsonObject(); j.addProperty("name",((Enum<?>)k).name()); for(Field f:c.getDeclaredFields()) if(!Modifier.isStatic(f.getModifiers())){ f.setAccessible(true); j.add(f.getName(),ser(f.get(k),4)); } a.add(j);} st.add(e+"#enum",a);} }catch(ClassNotFoundException x){}
    w("statics",st);
    JsonObject reg=new JsonObject(); for(var r:BuiltInRegistries.REGISTRY){ JsonArray a=new JsonArray(); for(var k:((Registry<?>)r).keySet()) if(k.getNamespace().equals(MI.ID)) a.add(k.toString()); if(a.size()>0) reg.add(((Registry<?>)r).key().location().toString(),a);} w("registries",reg);
    w("config",ser(new Object[]{statics(Class.forName(P+"config.MIStartupConfig"),3).toString(),statics(Class.forName(P+"config.MIServerConfig"),3).toString()},3));
  }
}
