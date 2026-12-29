# Benchmark only. Pass the address of the live List through an unused word below static data.
# The worker copies it before the next engine call. Never accept a List from the network.
/^define .*raster\.Renderer\.render\$/ {
    if (!/dereferenceable\(184\) %arg_2/) exit 1
    if (mode == "source") {
        print
        print "  store volatile ptr %arg_2, ptr inttoptr (i32 1016 to ptr)"
        print "  ret { i64, i64 } zeroinitializer"
        drop = 1
        next
    }
    sub(/%arg_2,/, "%own,")
    start = 1
}
drop && /^}/ { drop = 0 }
drop { next }
{ print }
start && /^entry_alloca:/ {
    print "  %other = load volatile ptr, ptr inttoptr (i32 1016 to ptr)"
    print "  %local = icmp eq ptr %other, null"
    print "  %arg_2 = select i1 %local, ptr %own, ptr %other"
    start = 0
}
