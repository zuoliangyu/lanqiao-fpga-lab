module top(input clock50, input clear_n, input button, input go, output [7:0] lights);
  reg [7:0] count;
  always @(posedge clock50 or negedge clear_n)
    if(!clear_n) count <= 0;
    else if(!button && go) count <= count + 1;
  assign lights=~count;
endmodule
